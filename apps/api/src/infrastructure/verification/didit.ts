import { verificationStart } from "@paysplit/contracts/onboarding";
import type { MarketCountry, VerificationMethod } from "@paysplit/contracts/onboarding";
import { z } from "zod";
import { providerCountries, type VerificationProvider } from "../../modules/onboarding/onboarding.domain.ts";

const providerOrigin = "https://verification.didit.me";
const sessionUrl = verificationStart.shape.url.refine((value) => {
  const url = new URL(value);
  return url.origin === "https://verify.didit.me" && !url.username && !url.password;
});
const date = z.iso.datetime({ offset: true }).nullish();
const scope = {
  session_id: z.uuid(),
  workflow_id: z.uuid(),
  vendor_data: z.uuid(),
  environment: z.literal("sandbox").optional(),
  session_kind: z.literal("user").optional(),
};
const identity = z.object({
  status: z.string(),
  issuing_state: z.string().nullish(),
  verification_method: z.string().nullish(),
  document_type: z.string().nullish(),
  document_subtype: z.string().nullish(),
  identifier_type: z.string().nullish(),
  id_lookup: z.object({ outcome: z.string().nullish(), identifier_type: z.string().nullish() }).nullish(),
});
const decisionResponse = z.object({
  ...scope,
  status: z.string(),
  session_url: sessionUrl.nullish(),
  expires_at: date,
  id_verifications: z.array(identity).nullish(),
  liveness_checks: z.array(z.object({ status: z.string() })).nullish(),
});
const startResponse = z.object({ ...scope, url: sessionUrl, expires_at: date });
const normalize = (value?: string | null) => value?.trim().toLowerCase();

export function interpretDiditDecision(payload: unknown, country: MarketCountry) {
  const result = decisionResponse.parse(payload);
  const check = result.id_verifications?.at(-1);
  const liveness = result.liveness_checks?.at(-1);
  const status = normalize(result.status) ?? "";
  const approved = status === "approved" && normalize(check?.status) === "approved" &&
    normalize(liveness?.status) === "approved" && check?.issuing_state?.toUpperCase() === providerCountries[country];

  let approvedMethod: VerificationMethod | null = null;
  if (approved && country === "NG" && normalize(check?.verification_method) === "id_lookup" &&
      normalize(check?.id_lookup?.outcome) === "match") {
    const identifiers = [check?.identifier_type, check?.id_lookup?.identifier_type, check?.document_subtype]
      .map(normalize);
    const bvn = identifiers.includes("bvn");
    const nin = identifiers.includes("nin");
    approvedMethod = bvn === nin ? "nigerian_lookup" : bvn ? "bvn" : "nin";
  }
  if (approved && country !== "NG" && normalize(check?.verification_method) !== "id_lookup" &&
      ["p", "passport"].includes(normalize(check?.document_type) ?? "")) {
    approvedMethod = "document";
  }

  return {
    sessionId: result.session_id,
    workflowId: result.workflow_id,
    vendorReference: result.vendor_data,
    status,
    approvedMethod,
    canResume: ["not started", "in progress", "resubmitted"].includes(status),
    url: result.session_url ?? null,
    expiresAt: result.expires_at ? new Date(result.expires_at) : null,
  };
}

export function diditVerification(apiKey: string, callback: string, request: typeof fetch = fetch): VerificationProvider {
  async function call(path: string, body?: object) {
    const response = await request(new URL(path, providerOrigin), {
      method: body ? "POST" : "GET",
      headers: { "x-api-key": apiKey, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Didit request did not succeed");
    }
    return response.json() as Promise<unknown>;
  }

  return {
    async start({ attemptId, workflowId, country }) {
      const result = startResponse.parse(await call("/v3/session/", {
        workflow_id: workflowId,
        vendor_data: attemptId,
        callback,
        sandbox_scenario: "approve",
        ...(country === "NG" ? {} : {
          expected_details: { id_country: providerCountries[country], expected_document_types: ["P"] },
        }),
      }));
      if (result.vendor_data !== attemptId || result.workflow_id !== workflowId) throw new Error("Didit session mismatch");
      return { sessionId: result.session_id, url: result.url,
        expiresAt: result.expires_at ? new Date(result.expires_at) : null };
    },
    async decision(sessionId, country) {
      const id = z.uuid().parse(sessionId);
      return interpretDiditDecision(await call(`/v3/session/${id}/decision/`), country);
    },
  };
}
