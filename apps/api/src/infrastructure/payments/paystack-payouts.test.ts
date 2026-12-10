import { randomBytes } from "node:crypto";
import { expect, it, vi } from "vitest";
import { paystackPayouts, sandboxPayoutBank } from "./paystack-payouts.ts";
import { paystackRecipients } from "./paystack-recipients.ts";

const testKey = `sk_test_${randomBytes(20).toString("hex")}`;
const { code, accountNumber } = sandboxPayoutBank;
const recipient = {
  domain: "test", currency: "NGN", type: "nuban", active: true, id: 42, recipient_code: "RCP_sandbox",
  details: { account_number: accountNumber, bank_code: code, account_name: "Sandbox Recipient" },
};
const reference = "psp-7f6bcf73-1411-4262-9b8d-b5e755e493ea";
const payout = {
  domain: "test", currency: "NGN", source: "balance", reference, amount: 10_000, status: "success",
  transfer_code: "TRF_sandbox", recipient, fee_charged: 1_000,
};
const envelope = (data: unknown, status = 200) => Response.json({ status: true, data }, { status });

it("uses only the allowed synthetic account for payouts and validates provider identity and amount", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(envelope(recipient, 201))
    .mockResolvedValueOnce(envelope({ ...payout, recipient: 42 }))
    .mockResolvedValueOnce(envelope(payout))
    .mockResolvedValueOnce(envelope({ ...payout, domain: "live" }));
  const liveFormatFixture = `sk_live_${randomBytes(20).toString("hex")}`;
  expect(paystackPayouts(liveFormatFixture, request)).toBeUndefined();
  const provider = paystackPayouts(testKey, request);
  if (!provider) throw Error("Missing fixture payout adapter");
  await expect(provider.recipient("001", { accountNumber, accountName: "Sandbox Recipient" })).rejects.toMatchObject({ disposition: "refused" });
  await expect(provider.recipient(code, { accountNumber: "1000000002", accountName: "Sandbox Recipient" })).rejects.toMatchObject({ disposition: "refused" });
  expect(request).not.toHaveBeenCalled();
  const saved = await provider.recipient(code, { accountNumber, accountName: "Sandbox Recipient" });
  expect(saved).toEqual({ id: 42, code: "RCP_sandbox", accountName: "Sandbox Recipient" });
  expect(await provider.submit(reference, 10_000n, saved)).toBe("TRF_sandbox");
  const [url, options] = request.mock.calls[1];
  expect(String(url)).toBe("https://api.paystack.co/transfer");
  expect(JSON.parse(String(options?.body))).toMatchObject({ source: "balance", currency: "NGN", reference, amount: 10_000, recipient: saved.code });
  expect(await provider.verify(reference)).toMatchObject({ reference, amountMinor: 10_000n, status: "success", merchantFeeMinor: 1_000n });
  await expect(provider.verify(reference)).rejects.toMatchObject({ disposition: "mismatch" });
});

it("treats only the provider's explicit absent response as permission to retry lookup", async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ status: false, message: "Transfer not found" }, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ status: false, message: "Maintenance" }, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ status: false, message: "Transfer not found" }, { status: 503 }));
  const provider = paystackPayouts(testKey, request);
  await expect(provider?.verify(reference)).resolves.toBeNull();
  await expect(provider?.verify(reference)).rejects.toMatchObject({ disposition: "uncertain" });
  await expect(provider?.verify(reference)).rejects.toMatchObject({ disposition: "uncertain" });
});

it("uses verified Test Mode recipient details for the published sample without a bank-resolve request", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(envelope(recipient, 201));
  const provider = paystackRecipients(testKey, request, true);
  expect(await provider?.banks()).toEqual([{ code, name: sandboxPayoutBank.name }]);
  await expect(provider?.resolve(code, "1000000002")).resolves.toBeNull();
  expect(await provider?.resolve(code, accountNumber)).toMatchObject({ accountNumber, accountName: "Sandbox Recipient" });
  expect(request).toHaveBeenCalledTimes(1);
  expect(String(request.mock.calls[0][0])).toBe("https://api.paystack.co/transferrecipient");
});
