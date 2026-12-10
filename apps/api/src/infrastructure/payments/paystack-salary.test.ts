import { describe, expect, it, vi } from "vitest";
import { paystackSalary } from "./paystack-salary.ts";

const testKey = `sk_test_${"0".repeat(40)}`;
const account = { id: 24, account_number: "1000000042", account_name: "PaySplit Test", bank: { name: "Test Bank", slug: "test-bank" },
  active: true, assigned: true };
const customer = { id: 1, email: "salary@example.test", customer_code: "CUS_f1", dedicated_account: account };
const payment = {
  id: 44, reference: "salary_example", domain: "test", channel: "dedicated_nuban", status: "success",
  amount: 100_000, currency: "NGN", paid_at: "2027-02-03T06:00:00.000Z",
  customer: { customer_code: customer.customer_code },
  authorization: { channel: "dedicated_nuban", receiver_bank_account_number: account.account_number,
    sender_bank_account_number: "XXXXXX9130" },
};

function respond(data: object) {
  return Response.json({ status: true, data });
}

describe("Paystack test salary adapter", () => {
  it("rejects live keys before making a request", () => {
    const request = vi.fn<typeof fetch>();
    expect(() => paystackSalary("sk_live_key", request)).toThrow();
    expect(request).not.toHaveBeenCalled();
  });

  it("normalizes the verified amount and receiving account without retaining masked payer data", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(respond(payment));
    const adapter = paystackSalary(testKey, request);
    expect(await adapter?.verify(payment.reference)).toEqual({
      providerPaymentId: "44", reference: payment.reference, amountMinor: 100_000n, paidAt: new Date(payment.paid_at),
      verifiedAt: expect.any(Date), payer: { environment: "paystack-test", bankCode: "DEMO_BANK", accountNumber: "1230001644", bankName: "Demo Bank" },
      providerCustomerCode: customer.customer_code, receiverAccountNumber: account.account_number,
    });
    expect(request.mock.calls[0][0]).toEqual(new URL("https://api.paystack.co/transaction/verify/salary_example"));
  });

  it("discards ordinary card charges and keeps pending transfers outside the ledger", async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(respond({ ...payment, channel: "card", authorization: { channel: "card" } }))
      .mockResolvedValueOnce(respond({ ...payment, status: "pending" }))
      .mockResolvedValueOnce(respond({ ...payment, domain: "live" }));
    const adapter = paystackSalary(testKey, request);
    await expect(adapter?.verify(payment.reference)).resolves.toBe("unrelated");
    await expect(adapter?.verify(payment.reference)).resolves.toBe("pending");
    await expect(adapter?.verify(payment.reference)).rejects.toMatchObject({ outcome: "mismatch" });
  });

  it("keeps an unavailable lookup retryable and quarantines a verified terminal payment", async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(respond({ ...payment, status: "failed" }));
    const adapter = paystackSalary(testKey, request);
    await expect(adapter?.verify(payment.reference)).rejects.toMatchObject({ outcome: "transient" });
    await expect(adapter?.verify(payment.reference)).rejects.toMatchObject({ outcome: "rejected" });
  });

  it("finds definitive test-account failures in the scan without a failure webhook", async () => {
    const failed = { ...payment, status: "failed", paid_at: null, created_at: "2027-02-03T06:00:00.000Z" };
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(respond([payment, failed, { ...failed, status: "abandoned" }, { ...failed, domain: "live" }, null]))
      .mockResolvedValueOnce(respond(failed))
      .mockResolvedValueOnce(respond({ ...failed, authorization: null }));
    const adapter = paystackSalary(testKey, request);
    const from = new Date("2027-02-03T05:00:00.000Z");
    const to = new Date("2027-02-03T07:00:00.000Z");
    const results = await adapter?.listDeposits(from, to, 1);
    expect(results?.deposits.map(item => item.status)).toEqual(["success", "failed"]);
    expect(new URL(String(request.mock.calls[0][0])).searchParams.has("status")).toBe(false);
    await expect(adapter?.verify(payment.reference)).resolves.toMatchObject({
      status: "failed", amountMinor: 100_000n, attemptedAt: new Date(failed.created_at),
      providerCustomerCode: customer.customer_code, receiverAccountNumber: account.account_number,
    });
    await expect(adapter?.verify(payment.reference)).rejects.toMatchObject({ outcome: "rejected" });
  });

  it("reads back an existing assignment without issuing another allocation request", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(respond(customer)).mockResolvedValueOnce(respond(account));
    const adapter = paystackSalary(testKey, request);
    await expect(adapter?.provision({ email: customer.email, firstName: "PaySplit", lastName: "Test", phone: "+2348030000042" }))
      .resolves.toMatchObject({ providerAccountId: "24", providerCustomerCode: customer.customer_code, accountNumber: account.account_number });
    expect(request.mock.calls.map(([, options]) => options?.method)).toEqual(["GET", "GET"]);
  });
});
