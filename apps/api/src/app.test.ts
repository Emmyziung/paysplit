import { createHmac } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import { sandboxDatabaseUrl } from "./database-config.ts";
import { paystackTestKey, verifyPaystackSignature } from "./security.ts";

const sandboxKey = "sk_test_module_one_fixture";

function harness() {
  const check = {
    findUnique: vi.fn(),
    updateMany: vi.fn().mockResolvedValue({ count: 0 }),
  };
  const providerEvent = { createMany: vi.fn().mockResolvedValue({ count: 1 }) };
  const session = { findUnique: vi.fn(), deleteMany: vi.fn().mockResolvedValue({ count: 1 }), create: vi.fn() };
  const db = { check, providerEvent, session } as unknown as Parameters<typeof createApp>[0];
  return { check, providerEvent, session, app: createApp(db, {
    bffToken: "bff-fixture", cronToken: "cron-fixture", operatorToken: "operator-fixture",
    paystackKey: sandboxKey,
    providerEnv: {
      BFF_TOKEN: "bff-fixture",
      AUTH_PROBE_TOKEN: "auth-fixture",
      SANDBOX_TEST_INBOX: "paysplit-fixture@example.com",
      SUPABASE_URL: "https://sandbox-fixture.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "publishable-fixture",
      PAYSTACK_TEST_SECRET_KEY: sandboxKey,
      DIDIT_SANDBOX_API_KEY: "didit-fixture",
      DIDIT_BVN_WORKFLOW_ID: "workflow-nigeria-fixture",
      DIDIT_NIN_WORKFLOW_ID: "workflow-nigeria-fixture",
      DIDIT_INTERNATIONAL_WORKFLOW_ID: "workflow-international-fixture",
    },
  }) };
}

describe("Module 1 sandbox boundaries", () => {
  it("restricts the hosting status to the BFF", async () => {
    const { app, check } = harness();
    await request(app).get("/healthz").expect(200, { ok: true });
    await request(app).get("/internal/hosting").expect(401);
    expect(check.findUnique).not.toHaveBeenCalled();
    check.findUnique.mockResolvedValueOnce({ completedAt: new Date() });
    const response = await request(app).get("/internal/hosting")
      .set("Authorization", "Bearer bff-fixture").expect(200);
    expect(response.body).toEqual({ database: "verified", instanceStartedAt: expect.any(String) });
  });

  it("keeps the cron and operator credentials separate", async () => {
    const { app, check } = harness();
    await request(app).post("/internal/cron").set("Authorization", "Bearer bff-fixture").expect(401);
    await request(app).post("/internal/operator/hosting").set("Authorization", "Bearer cron-fixture").expect(401);
    expect(check.updateMany).not.toHaveBeenCalled();
    const hosting = await request(app).get("/internal/hosting")
      .set("Authorization", "Bearer bff-fixture").expect(200);
    const scheduled = await request(app).post("/internal/cron")
      .set("Authorization", "Bearer cron-fixture").expect(200);
    expect(scheduled.body).toEqual({ completed: 0, instanceStartedAt: hosting.body.instanceStartedAt });
    expect(check.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { kind: "cron", completedAt: null },
    }));
  });

  it("validates a Paystack event before requesting a deduplicated write", async () => {
    const { app, providerEvent } = harness();
    const body = JSON.stringify({ event: "charge.success", data: { reference: "salary-test-1", domain: "test" } });
    const signature = createHmac("sha512", sandboxKey).update(body).digest("hex");
    await request(app).post("/webhooks/paystack").type("json").send(body).expect(401);
    await request(app).post("/webhooks/paystack").type("json").set("X-Paystack-Signature", signature)
      .send(body.replace("salary-test-1", "salary-test-2")).expect(401);
    expect(providerEvent.createMany).not.toHaveBeenCalled();
    await request(app).post("/webhooks/paystack").type("json").set("X-Paystack-Signature", signature)
      .send(body).expect(200);
    expect(providerEvent.createMany).toHaveBeenCalledExactlyOnceWith({
      data: { provider: "paystack", type: "charge.success", reference: "salary-test-1" },
      skipDuplicates: true,
    });
  });

  it("accepts a fresh webhook signing secret and refuses a stale signature or live key", () => {
    const body = Buffer.from('{"event":"charge.success"}');
    const now = 1_796_641_526;
    const signingSecret = "whsec_module_one_fixture";
    const signature = createHmac("sha512", signingSecret).update(`${now}.`).update(body).digest("hex");
    const headers = { modern: `t=${now},v1=whk_fixture:${signature}` };
    expect(verifyPaystackSignature(body, headers, { now, signingSecret })).toBe(true);
    expect(verifyPaystackSignature(body, headers, { now: now + 301, signingSecret })).toBe(false);
    expect(paystackTestKey("sk_live_fixture")).toBeUndefined();
  });

  it.each([true, false])("recovers a missed test deposit only if its Paystack customer owns the account (%s)", async (assigned) => {
    const { app, providerEvent } = harness();
    const account = {
      id: 123, account_number: "0000000010", bank: { name: "Test Bank", slug: "test-bank" },
      currency: "NGN", active: true, assigned: true,
    };
    const reference = "salary-test-missed-webhook";
    const fetchProvider = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ status: true, data: {
        ...account, customer: { id: 6, customer_code: "CUS_sandbox_echo" },
      } }))
      .mockResolvedValueOnce(Response.json({ status: true, data: {
        domain: "test", status: "success", reference, currency: "NGN", amount: 100_000,
        customer: { customer_code: "CUS_owner" },
        authorization: { channel: "dedicated_nuban", receiver_bank_account_number: account.account_number },
      } }))
      .mockResolvedValueOnce(Response.json({ status: true, data: {
        id: 7, customer_code: "CUS_owner", dedicated_account: assigned ? account : { ...account, id: 456 },
      } }));
    try {
      await request(app).post("/internal/operator/paystack/receipts")
        .set("Authorization", "Bearer operator-fixture")
        .send({ accountId: account.id, reference, amountMinor: 100_000 })
        .expect(assigned ? 200 : 409);
      expect(fetchProvider).toHaveBeenLastCalledWith("https://api.paystack.co/customer/CUS_owner", expect.any(Object));
      if (assigned) {
        expect(providerEvent.createMany).toHaveBeenCalledExactlyOnceWith({
          data: { provider: "paystack", type: "receipt.verified", reference }, skipDuplicates: true,
        });
      } else {
        expect(providerEvent.createMany).not.toHaveBeenCalled();
      }
    } finally {
      fetchProvider.mockRestore();
    }
  });

  it("reuses a verified customer-side Paystack assignment on provisioning retry", async () => {
    const { app } = harness();
    const owner = { id: 7, customer_code: "CUS_owner" };
    const account = {
      id: 123, account_number: "0000000010", bank: { name: "Test Bank", slug: "test-bank" },
      currency: "NGN", active: true, assigned: true,
    };
    const fetchProvider = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ status: true, data: owner }))
      .mockResolvedValueOnce(Response.json({ status: true, data: { ...owner, dedicated_account: account } }))
      .mockResolvedValueOnce(Response.json({ status: true, data: {
        ...account, customer: { id: 6, customer_code: "CUS_sandbox_echo" },
      } }));
    try {
      await request(app).post("/internal/operator/paystack/accounts/bvn")
        .set("Authorization", "Bearer operator-fixture")
        .expect(200, { id: account.id, accountNumber: account.account_number, bank: account.bank.name });
      expect(fetchProvider.mock.calls.map(([url]) => url)).toEqual([
        "https://api.paystack.co/customer", "https://api.paystack.co/customer/CUS_owner",
        "https://api.paystack.co/dedicated_account/123",
      ]);
    } finally {
      fetchProvider.mockRestore();
    }
  });

  it("pins Supabase TLS verification and isolates migration metadata", () => {
    const source = "postgresql://probe@example.pooler.supabase.com:5432/postgres?sslmode=disable";
    const runtime = new URL(sandboxDatabaseUrl(source, "node-postgres"));
    expect(runtime.searchParams.get("sslmode")).toBe("verify-full");
    expect(runtime.searchParams.get("sslrootcert")).toBeTruthy();
    const migration = new URL(sandboxDatabaseUrl(source, "prisma-cli"));
    expect(migration.searchParams.get("sslaccept")).toBe("strict");
    expect(migration.searchParams.get("schema")).toBe("sandbox");
  });

  it.each([
    "DATABASE_URL=postgresql://probe:fixture@localhost:5432/postgres",
    '"postgresql://probe:fixture@localhost:5432/postgres"',
    "https://example.com",
  ])("gives a safe error for an invalid database setting", (input) => {
    expect(() => sandboxDatabaseUrl(input, "node-postgres")).toThrow(
      /^Expected a PostgreSQL connection URL\. Paste only the URL without the variable name or quotation marks\.$/,
    );
  });

  it("rejects missing and expired sandbox sessions and revokes the digest on sign-out", async () => {
    const { app, session } = harness();
    const token = "a".repeat(64);
    session.findUnique.mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ expiresAt: new Date(0) })
      .mockResolvedValueOnce({ expiresAt: new Date(Date.now() + 60_000) });
    const send = (method: "get" | "delete") => request(app)[method]("/internal/auth/session")
      .set("Authorization", "Bearer bff-fixture").set("X-PaySplit-Session", token);
    await send("get").expect(401);
    await send("get").expect(401);
    await send("get").expect(200, { status: "signed in" });
    await send("delete").expect(204);
    expect(session.deleteMany).toHaveBeenCalledWith({
      where: { digest: expect.stringMatching(/^[a-f0-9]{64}$/) },
    });
    expect(session.deleteMany.mock.calls[0]?.[0].where.digest).not.toBe(token);
  });

  it("reports an unavailable Auth provider without creating a session", async () => {
    const { app, session } = harness();
    const fetchProvider = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      Response.json({ message: "Service unavailable" }, { status: 503 }),
    );
    try {
      await request(app).post("/internal/auth")
        .set("Authorization", "Bearer bff-fixture")
        .set("X-PaySplit-Auth-Probe", "auth-fixture")
        .send({ action: "confirm", email: "paysplit-fixture@example.com", code: "000000" })
        .expect(503, { message: "Code verification is temporarily unavailable." });
      expect(session.create).not.toHaveBeenCalled();
    } finally {
      fetchProvider.mockRestore();
    }
  });

  const ninIdentity = {
    status: "Approved", issuing_state: "NGA", verification_method: "id_lookup",
    id_lookup: { source: "NIMC", outcome: "match" },
  };
  const bvnIdentity = { ...ninIdentity, id_lookup: { source: "NIBSS", outcome: "match" } };

  it.each([
    { name: "the NIN lookup and liveness pass", changes: {}, approved: true },
    {
      name: "the BVN lookup and liveness pass on the shared workflow",
      path: "bvn", changes: { id_verifications: [bvnIdentity] }, approved: true,
    },
    {
      name: "the international document and liveness pass",
      path: "international",
      changes: {
        workflow_id: "workflow-international-fixture",
        id_verifications: [{ status: "Approved", verification_method: "document" }],
      },
      approved: true,
    },
    { name: "BVN evidence appears on a NIN session", changes: { id_verifications: [bvnIdentity] }, approved: false },
    {
      name: "the provider response does not identify which registry was used",
      changes: { id_verifications: [{ ...ninIdentity, id_lookup: { source: "NIMC / NIBSS", outcome: "match" } }] },
      approved: false,
    },
    {
      name: "the Nigerian identity is missing a registry match",
      changes: { id_verifications: [{ ...ninIdentity, id_lookup: { source: "NIMC", outcome: "no_match" } }] },
      approved: false,
    },
    { name: "liveness is incomplete", changes: { liveness_checks: [] }, approved: false },
    {
      name: "the latest liveness attempt is declined",
      changes: { liveness_checks: [{ status: "Approved" }, { status: "Declined" }] },
      approved: false,
    },
    { name: "the session expired", changes: { expires_at: "2000-01-01T00:00:00Z" }, approved: false },
    { name: "the workflow is different", changes: { workflow_id: "workflow-bvn-fixture" }, approved: false },
    { name: "the session is pending", changes: { status: "In Progress" }, approved: false },
  ])("reports Didit eligibility correctly when $name", async ({ path = "nin", changes, approved }) => {
    const { app, check } = harness();
    const id = "a233cbeb-f472-4866-b439-57cfbced3072";
    const handle = "ee85413b-85c5-4487-a8c3-20d7ee24e9c6";
    const decision = {
      session_id: id,
      vendor_data: handle,
      status: "APPROVED",
      workflow_id: "workflow-nigeria-fixture",
      id_verifications: [ninIdentity],
      liveness_checks: [{ status: "Approved" }],
      ...changes,
    };
    check.findUnique.mockResolvedValueOnce({ kind: `didit:${path}` });
    const fetchProvider = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(decision));
    try {
      await request(app).get(`/internal/operator/didit/sessions/${id}/${handle}`)
        .set("Authorization", "Bearer operator-fixture")
        .expect(200, { status: decision.status, approved });
    } finally {
      fetchProvider.mockRestore();
    }
  });

  it("reports only boolean approval checks to an authenticated Didit operator", async () => {
    const { app, check } = harness();
    const id = "a233cbeb-f472-4866-b439-57cfbced3072";
    const handle = "ee85413b-85c5-4487-a8c3-20d7ee24e9c6";
    const route = `/internal/operator/didit/sessions/${id}/${handle}?diagnostics=true`;
    await request(app).get(route).expect(401);
    check.findUnique.mockResolvedValueOnce({ kind: "didit:nin" });
    const fetchProvider = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({
      session_id: id, vendor_data: handle, status: "Approved", workflow_id: "workflow-nigeria-fixture",
      id_verifications: [{
        ...ninIdentity, full_name: "Private fixture", identification_number: "00000000000",
        id_lookup: { ...ninIdentity.id_lookup, comparison: [{ field: "national_identification_number", provided: "00000000000" }] },
      }],
      liveness_checks: [{ status: "In Progress", video_url: "https://example.com/private-video" }],
    }));
    try {
      await request(app).get(route).set("Authorization", "Bearer operator-fixture").expect(200, {
        status: "Approved", approved: false,
        checks: {
          workflowMatches: true, sessionCurrent: true, sessionApproved: true, identityApproved: true,
          livenessApproved: false, issuingCountryMatches: true, lookupUsed: true,
          lookupMatched: true, registryMatches: true,
        },
        evidence: {
          livenessRecorded: true, registrySourceRecorded: true, bvnRegistryNamed: false, ninRegistryNamed: true,
          bvnIdentifierNamed: false, ninIdentifierNamed: true,
        },
      });
    } finally {
      fetchProvider.mockRestore();
    }
  });
});
