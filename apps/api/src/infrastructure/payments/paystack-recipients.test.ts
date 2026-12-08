import { describe, expect, it, vi } from "vitest";
import { paystackRecipients } from "./paystack-recipients.ts";

describe("Paystack sandbox recipient lookup", () => {
  it("uses the sandbox bank and requires the provider to confirm the exact account and bank", async () => {
    const fixture = (bankId: number) => Response.json({
      status: true, data: { account_number: "1000000001", account_name: "Sandbox Recipient", bank_id: bankId },
    });
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(fixture(24)).mockResolvedValueOnce(fixture(7));
    const provider = paystackRecipients("sk_test_fixture", fetch);
    await expect(provider?.banks()).resolves.toEqual([{ code: "001", name: "Paystack Test Bank" }]);
    await expect(provider?.resolve("057", "1000000001")).resolves.toBeNull();
    await expect(provider?.resolve("001", "1000000001")).resolves.toMatchObject({ accountName: "Sandbox Recipient" });
    await expect(provider?.resolve("001", "1000000001")).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("reports the status and operation of an upstream failure without returning details from Paystack", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ message: "Sample provider text" }, { status: 403 }));
    const provider = paystackRecipients("sk_test_fixture", fetch);
    expect(provider).toBeDefined();
    await expect(provider?.resolve("001", "1000000001")).rejects.toMatchObject({
      operation: "resolve", reason: "http", upstreamStatus: 403, detail: "Paystack resolve returned HTTP 403.",
    });
  });

  it("honors the declared cooldown and suppresses repeated calls to the throttled endpoint", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response("Busy", {
        status: 429, headers: { "Retry-After": "36", "Content-Type": "text/html" },
      }));
    const provider = paystackRecipients("sk_test_fixture", fetch);
    expect(provider).toBeDefined();
    await expect(provider?.resolve("001", "1000000001")).rejects.toMatchObject({
      retryAfter: 36, detail: "Paystack resolve returned HTTP 429 with a non-JSON response.",
    });
    await expect(provider?.resolve("001", "1000000001")).rejects.toMatchObject({ upstreamStatus: 429 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("distinguishes an unexpected response from a rejected account", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ status: true, data: {} }))
      .mockResolvedValueOnce(Response.json({ status: false }, { status: 422 }));
    const provider = paystackRecipients("sk_test_fixture", fetch);
    expect(provider).toBeDefined();
    await expect(provider?.resolve("001", "1000000001")).rejects.toMatchObject({ operation: "resolve", reason: "response" });
    await expect(provider?.resolve("001", "1000000001")).resolves.toBeNull();
  });
});
