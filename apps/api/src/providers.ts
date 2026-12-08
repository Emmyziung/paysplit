import { randomUUID } from "node:crypto";
import type { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "./generated/prisma/client.ts";
const diditPath = z.enum(["bvn", "nin", "international"]);
const identifierType = z.enum(["BVN", "NIN"]).optional().catch(undefined);
const identifierMetadata = z.object({
  id_type: identifierType,
  identifier_type: identifierType,
  identifierType,
  document_type: identifierType,
  document_subtype: identifierType,
}).nullish().catch(undefined);

function fieldNames(record: Record<string, unknown> | null | undefined) {
  return Object.keys(record ?? {}).filter((key) => /^[a-z][a-z0-9_]{0,63}$/.test(key)).sort();
}

async function callProvider<T>(
  url: string, headers: Record<string, string>, schema: z.ZodType<T>, body?: object,
) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { ...headers, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Provider returned HTTP ${response.status}`);
  }
  return schema.parse(await response.json());
}

export function registerDiditChecks(router: Router, db: Pick<PrismaClient, "check">, env: NodeJS.ProcessEnv) {
  const workflows = {
    bvn: env.DIDIT_BVN_WORKFLOW_ID,
    nin: env.DIDIT_NIN_WORKFLOW_ID,
    international: env.DIDIT_INTERNATIONAL_WORKFLOW_ID,
  };
  router.post("/didit/sessions", async (req, res) => {
    const input = z.object({
      path: diditPath,
      scenario: z.enum([
        "approve", "decline_database_no_match", "decline_document_expired", "decline_liveness_attack",
        "lookup_no_match", "lookup_provider_error",
      ]).default("approve"),
    }).safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: "Invalid Didit test scenario." });
      return;
    }
    const workflow = workflows[input.data.path];
    const apiKey = env.DIDIT_SANDBOX_API_KEY;
    if (!workflow || !apiKey) {
      res.status(503).json({ error: "Configure the selected Didit sandbox workflow." });
      return;
    }
    const handle = randomUUID();
    const session = await callProvider(
      "https://verification.didit.me/v3/session/", { "x-api-key": apiKey },
      z.object({ session_id: z.uuid(), url: z.url({ protocol: /^https$/ }) }),
      { workflow_id: workflow, vendor_data: handle, sandbox_scenario: input.data.scenario },
    );
    await db.check.create({
      data: { key: `didit:${session.session_id}:${handle}`, kind: `didit:${input.data.path}` },
    });
    res.status(201).json({ sessionId: session.session_id, handle, url: session.url });
  });

  router.get("/didit/sessions/:id/:handle", async (req, res) => {
    const input = z.object({ id: z.uuid(), handle: z.uuid() }).safeParse(req.params);
    const apiKey = env.DIDIT_SANDBOX_API_KEY;
    if (!input.success || !apiKey) {
      res.status(400).json({ error: "Invalid or unconfigured test session." });
      return;
    }
    const { id, handle } = input.data;
    const record = await db.check.findUnique({ where: { key: `didit:${id}:${handle}` } });
    if (!record) {
      res.sendStatus(404);
      return;
    }
    const path = diditPath.safeParse(record.kind.slice("didit:".length));
    if (!record.kind.startsWith("didit:") || !path.success || !workflows[path.data]) {
      res.status(409).json({ error: "The test session no longer matches a configured Didit workflow." });
      return;
    }
    const workflow = workflows[path.data];
    const check = z.object({ status: z.string() });
    const identityCheck = check.extend({
      issuing_state: z.string().nullish(),
      verification_method: z.string().nullish(),
      document_type: z.string().nullish().catch(undefined),
      document_subtype: z.string().nullish().catch(undefined),
      identifier_type: z.string().nullish().catch(undefined),
      extra_fields: identifierMetadata,
      extracted_data: identifierMetadata,
      id_lookup: z.object({
        source: z.string().nullish(),
        outcome: z.string().nullish(),
        identifier_type: z.string().nullish().catch(undefined),
        comparison: z.array(z.object({
          field: z.string().nullish(),
          label: z.string().nullish(),
          provided: identifierType,
          record: identifierType,
        })).nullish().catch(undefined),
      }).loose().nullish(),
    }).loose();
    const decision = await callProvider(
      `https://verification.didit.me/v3/session/${id}/decision/`, { "x-api-key": apiKey },
      z.object({
        session_id: z.literal(id), vendor_data: z.literal(handle), status: z.string(), workflow_id: z.string(),
        expires_at: z.iso.datetime({ offset: true }).nullish(),
        environment: z.literal("sandbox").optional(),
        id_verifications: z.array(identityCheck).nullish(),
        liveness_checks: z.array(check).nullish(),
      }),
    );
    const identity = decision.id_verifications?.at(-1);
    const source = identity?.id_lookup?.source ?? "";
    const isBvnSource = /\b(?:NIBSS|BVN)\b/i.test(source);
    const isNinSource = /\b(?:NIMC|NIN)\b/i.test(source);
    const matchesRegistry = path.data === "bvn" ? isBvnSource && !isNinSource : isNinSource && !isBvnSource;
    const identifierLabels = [
      identity?.document_type, identity?.document_subtype, identity?.identifier_type, identity?.id_lookup?.identifier_type,
      ...Object.values(identity?.extra_fields ?? {}), ...Object.values(identity?.extracted_data ?? {}),
      ...(identity?.id_lookup?.comparison ?? []).flatMap(({ field, label, provided, record }) =>
        /^(identifier|identification|document)[ _]type$/i.test(field ?? label ?? "")
          ? [field, label, provided, record] : [field, label]),
    ].map((label) => label?.trim().replaceAll("_", " ").toUpperCase());
    const checks = {
      workflowMatches: decision.workflow_id === workflow,
      sessionCurrent: !decision.expires_at || Date.parse(decision.expires_at) > Date.now(),
      sessionApproved: decision.status.toUpperCase() === "APPROVED",
      identityApproved: identity?.status.toUpperCase() === "APPROVED",
      livenessApproved: decision.liveness_checks?.at(-1)?.status.toUpperCase() === "APPROVED",
      ...(path.data === "international" ? {} : {
        issuingCountryMatches: identity?.issuing_state === "NGA",
        lookupUsed: identity?.verification_method === "id_lookup",
        lookupMatched: identity?.id_lookup?.outcome === "match",
        registryMatches: matchesRegistry,
      }),
    };
    res.json({
      status: decision.status,
      approved: Object.values(checks).every(Boolean),
      ...(req.query.diagnostics === "true" ? {
        checks,
        evidence: {
          livenessRecorded: Boolean(decision.liveness_checks?.length),
          registrySourceRecorded: Boolean(source),
          bvnRegistryNamed: isBvnSource,
          ninRegistryNamed: isNinSource,
          bvnIdentifierNamed: identifierLabels.some((label) => /^(?:NGA )?(?:BVN|BANK VERIFICATION NUMBER)$/.test(label ?? "")),
          ninIdentifierNamed: identifierLabels.some((label) => /^(?:NGA )?(?:NIN|NATIONAL IDENTIFICATION NUMBER)$/.test(label ?? "")),
          identityFields: fieldNames(identity),
          lookupFields: fieldNames(identity?.id_lookup),
        },
      } : {}),
    });
  });
}
