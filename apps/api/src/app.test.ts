import { createHmac } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import { paystackTestKey, verifyPaystackSignature } from "./security.ts";

const sandboxKey = "sk_test_module_one_fixture";

function harness() {
  const check = {
    findUnique: vi.fn(),
    updateMany: vi.fn().mockResolvedValue({ count: 0 }),
  };
  const providerEvent = { createMany: vi.fn().mockResolvedValue({ count: 1 }) };
  const db = { check, providerEvent } as unknown as Parameters<typeof createApp>[0];
  return { check, providerEvent, app: createApp(db, {
    bffToken: "bff-fixture", cronToken: "cron-fixture", operatorToken: "operator-fixture",
    paystackKey: sandboxKey,
  }) };
}

describe("Module 1 sandbox boundaries", () => {
  it("restricts the hosting status to the BFF", async () => {
    const { app, check } = harness();
    await request(app).get("/healthz").expect(200, { ok: true });
    await request(app).get("/internal/hosting").expect(401);
    expect(check.findUnique).not.toHaveBeenCalled();
    check.findUnique.mockResolvedValueOnce({ completedAt: new Date() });
    await request(app).get("/internal/hosting").set("Authorization", "Bearer bff-fixture")
      .expect(200, { database: "verified" });
  });

  it("keeps the cron and operator credentials separate", async () => {
    const { app, check } = harness();
    await request(app).post("/internal/cron").set("Authorization", "Bearer bff-fixture").expect(401);
    await request(app).post("/internal/operator/hosting").set("Authorization", "Bearer cron-fixture").expect(401);
    expect(check.updateMany).not.toHaveBeenCalled();
    await request(app).post("/internal/cron").set("Authorization", "Bearer cron-fixture")
      .expect(200, { completed: 0 });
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
});
