import { describe, expect, it, vi } from "vitest";
import { paystackRecipients } from "./paystack-recipients.ts";

const banks = () => Response.json({ status: true, data: [
  { id: 1, code: "057", name: "Zenith Bank", active: true, currency: "NGN", type: "nuban" },
] });

describe("Paystack recipient failures", () => {
  it("reports the status and operation of an upstream failure without returning details from Paystack", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(banks()).mockResolvedValueOnce(Response.json({ message: "Sample provider text" }, { status: 403 }));
    const provider = paystackRecipients("sk_test_fixture", fetch);
    expect(provider).toBeDefined();
    await expect(provider?.resolve("057", "1000000001")).rejects.toMatchObject({
      operation: "resolve", reason: "http", upstreamStatus: 403, detail: "Paystack resolve returned HTTP 403.",
    });
  });

  it("honors the declared cooldown and suppresses repeated calls to the throttled endpoint", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(banks()).mockResolvedValueOnce(new Response("Busy", {
        status: 429, headers: { "Retry-After": "36", "Content-Type": "text/html" },
      }));
    const provider = paystackRecipients("sk_test_fixture", fetch);
    expect(provider).toBeDefined();
    await expect(provider?.resolve("057", "1000000001")).rejects.toMatchObject({
      retryAfter: 36, detail: "Paystack resolve returned HTTP 429 with a non-JSON response.",
    });
    await expect(provider?.resolve("057", "1000000001")).rejects.toMatchObject({ upstreamStatus: 429 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("distinguishes an unexpected response from a rejected account", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(banks()).mockResolvedValueOnce(Response.json({ status: true, data: {} }))
      .mockResolvedValueOnce(banks()).mockResolvedValueOnce(Response.json({ status: false }, { status: 422 }));
    const provider = paystackRecipients("sk_test_fixture", fetch);
    expect(provider).toBeDefined();
    await expect(provider?.resolve("057", "1000000001")).rejects.toMatchObject({ operation: "resolve", reason: "response" });
    await expect(provider?.resolve("057", "1000000001")).resolves.toBeNull();
  });
});
