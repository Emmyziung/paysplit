import { createHmac } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import { sandboxDatabaseUrl } from "./database-config.ts";
import { paystackTestKey, verifyPaystackSignature } from "./security.ts";

const sandboxKey = "sk_test_module_one_fixture";

function harness(options: Parameters<typeof createApp>[1] = {}) {
  const check = {
    findUnique: vi.fn(),
    updateMany: vi.fn().mockResolvedValue({ count: 0 }),
  };
  const providerEvent = { createMany: vi.fn().mockResolvedValue({ count: 1 }) };
  const db = { check, providerEvent } as unknown as Parameters<typeof createApp>[0];
  return { check, providerEvent, app: createApp(db, {
    bffToken: "bff-fixture", cronToken: "cron-fixture", paystackKey: sandboxKey, ...options,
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

  it("keeps the cron and BFF credentials separate", async () => {
    const { app, check } = harness();
    await request(app).post("/internal/cron").set("Authorization", "Bearer bff-fixture").expect(401);
    await request(app).get("/internal/hosting").set("Authorization", "Bearer cron-fixture").expect(401);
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

  it("queues only authenticated Test Mode virtual account deposits for readback", async () => {
    const salaryDeposits = { enqueue: vi.fn(), recover: vi.fn() };
    const { app, providerEvent } = harness({ salaryDeposits });
    const notify = (domain: string, channel: string, authenticated: boolean) => {
      const body = JSON.stringify({ event: "charge.success", data: { reference: "salary-fixture", domain, channel, amount: 100_000 } });
      const signature = authenticated ? createHmac("sha512", sandboxKey).update(body).digest("hex") : "invalid";
      return request(app).post("/webhooks/paystack").type("json").set("X-Paystack-Signature", signature).send(body);
    };
    await notify("test", "dedicated_nuban", false).expect(401);
    await notify("live", "dedicated_nuban", true).expect(200);
    await notify("test", "card", true).expect(200);
    expect(salaryDeposits.enqueue).not.toHaveBeenCalled();
    await notify("test", "dedicated_nuban", true).expect(200);
    expect(salaryDeposits.enqueue).toHaveBeenCalledExactlyOnceWith("salary-fixture", 100_000);
    expect(providerEvent.createMany).not.toHaveBeenCalled();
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

  it.each([
    "/internal/operator/paystack/accounts/bvn",
    "/internal/operator/paystack/receipts",
    "/internal/operator/paystack/payouts",
    "/internal/operator/email",
    "/internal/operator/sentry",
    "/internal/operator/didit/sessions",
    "/internal/operator/didit/sessions/a233cbeb-f472-4866-b439-57cfbced3072/ee85413b-85c5-4487-a8c3-20d7ee24e9c6",
    "/internal/auth",
    "/internal/auth/session",
    "/internal/operator/hosting",
    "/internal/operator/jobs",
    "/internal/operator/jobs/module-1-restart",
  ])("keeps the retired test endpoint %s unavailable", async (route) => {
    const { app } = harness();
    await request(app).options(route).set("Authorization", "Bearer operator-fixture").expect(404);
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

});
