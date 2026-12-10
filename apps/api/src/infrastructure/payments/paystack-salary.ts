import type { SalaryPayer } from "../../modules/salary/salary-payer.ts";
import { z } from "zod";
import { paystackTestKey } from "../../security.ts";

const providerId = z.int().positive();
const boundedText = z.string().trim().min(1).max(160);
const reference = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const customerCode = z.string().regex(/^CUS_[A-Za-z0-9_]{1,80}$/);
const virtualAccount = z.object({
  id: providerId,
  account_number: z.string().regex(/^\d{10}$/),
  account_name: boundedText,
  bank: z.object({ name: boundedText, slug: z.literal("test-bank") }),
  active: z.literal(true),
  assigned: z.literal(true),
});
const paystackCustomer = z.object({
  id: providerId,
  email: z.email(),
  customer_code: customerCode,
  dedicated_account: virtualAccount.nullish(),
});
const paymentState = z.object({
  id: providerId,
  reference,
  domain: z.string(),
  status: z.string(),
  channel: z.string().optional(),
  amount: z.int().positive().max(999_999_999_999_999),
  currency: z.string(),
  paid_at: z.iso.datetime({ offset: true }).nullish(),
  paidAt: z.iso.datetime({ offset: true }).nullish(),
  created_at: z.iso.datetime({ offset: true }).nullish().catch(null),
  createdAt: z.iso.datetime({ offset: true }).nullish().catch(null),
  customer: z.object({ customer_code: customerCode }).optional(),
  authorization: z.object({
    channel: z.string().optional(),
    receiver_bank_account_number: z.string().regex(/^\d{10}$/).nullish(),
  }).nullish(),
});
const listedDeposit = z.object({
  domain: z.literal("test"), channel: z.literal("dedicated_nuban"), status: z.enum(["success", "failed"]),
  reference, amount: z.int().positive().max(999_999_999_999_999),
});

export class SalaryProviderError extends Error {
  readonly outcome: "transient" | "rejected" | "mismatch";

  constructor(outcome: SalaryProviderError["outcome"]) {
    super("Paystack salary operation could not be confirmed");
    this.outcome = outcome;
  }
}

// The assessment uses one simulated payer. This identity is attached only to verified Test Mode deposits.
export const demoBankPayer: SalaryPayer = {
  environment: "paystack-test", bankCode: "DEMO_BANK", accountNumber: "1230001644", bankName: "Demo Bank",
};

export type VerifiedSalaryTransfer = {
  providerPaymentId: string;
  reference: string;
  amountMinor: bigint;
  paidAt: Date;
  verifiedAt: Date;
  payer: SalaryPayer;
  providerCustomerCode: string;
  receiverAccountNumber: string;
};

export type VerifiedSalaryFailure = Pick<VerifiedSalaryTransfer,
  "providerPaymentId" | "reference" | "amountMinor" | "providerCustomerCode" | "receiverAccountNumber"
> & { status: "failed"; attemptedAt: Date };

export function paystackSalary(testKey: string | undefined, request = fetch) {
  if (!testKey) return undefined;
  if (!paystackTestKey(testKey)) throw new Error("PaySplit requires a Paystack test secret key.");

  async function get<T extends z.ZodType>(path: string, schema: T, body?: object): Promise<z.infer<T> | null> {
    let response: Response;
    try {
      response = await request(new URL(path, "https://api.paystack.co"), {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${testKey}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      throw new SalaryProviderError("transient");
    }
    if (response.status === 404 && !body) return null;
    if (response.status === 429 || response.status >= 500) throw new SalaryProviderError("transient");
    // A rejected HTTP lookup does not establish the outcome of a deposit.
    if (!response.ok) throw new SalaryProviderError(body ? "rejected" : "transient");
    const envelope = z.object({ status: z.literal(true), data: z.unknown() }).safeParse(await response.json().catch(() => null));
    if (!envelope.success) throw new SalaryProviderError("mismatch");
    const result = schema.safeParse(envelope.data.data);
    if (!result.success) throw new SalaryProviderError("mismatch");
    return result.data;
  }

  function readCustomer(id: string) {
    return get(`/customer/${encodeURIComponent(id)}`, paystackCustomer);
  }

  return {
    async provision(input: { email: string; firstName: string; lastName: string; phone: string }) {
      let customer = await readCustomer(input.email);
      if (!customer) {
        const created = await get("/customer", paystackCustomer, {
          email: input.email, first_name: input.firstName, last_name: input.lastName, phone: input.phone,
        });
        if (!created) throw new SalaryProviderError("transient");
        customer = await readCustomer(created.customer_code);
        if (!customer || customer.id !== created.id || customer.customer_code !== created.customer_code) {
          throw new SalaryProviderError("mismatch");
        }
      }
      if (customer.email.toLowerCase() !== input.email.toLowerCase()) throw new SalaryProviderError("mismatch");
      let assignment = customer.dedicated_account;
      if (!assignment) {
        const created = await get("/dedicated_account", virtualAccount, { customer: customer.id, preferred_bank: "test-bank" });
        const after = await readCustomer(customer.customer_code);
        assignment = after?.dedicated_account;
        if (!created || !assignment || after?.id !== customer.id || after.customer_code !== customer.customer_code ||
            assignment.id !== created.id || assignment.account_number !== created.account_number) {
          throw new SalaryProviderError("mismatch");
        }
      }
      const account = await get(`/dedicated_account/${assignment.id}`, virtualAccount);
      if (!account || account.id !== assignment.id || account.account_number !== assignment.account_number) {
        throw new SalaryProviderError("mismatch");
      }
      return {
        providerCustomerCode: customer.customer_code,
        providerAccountId: String(account.id),
        accountName: account.account_name,
        accountNumber: account.account_number,
        bankName: account.bank.name,
      };
    },
    async listDeposits(from: Date, to: Date, page: number) {
      const query = new URLSearchParams({
        from: from.toISOString(), to: to.toISOString(), perPage: "50", page: String(page),
      });
      const rows = await get(`/transaction?${query}`, z.array(z.unknown()));
      if (!rows) throw new SalaryProviderError("transient");
      return {
        deposits: rows.flatMap((item) => {
          const result = listedDeposit.safeParse(item);
          return result.success ? [result.data] : [];
        }),
        hasMore: rows.length === 50,
      };
    },
    async verify(ref: string): Promise<VerifiedSalaryTransfer | VerifiedSalaryFailure | "pending" | "unrelated"> {
      const payment = await get(`/transaction/verify/${encodeURIComponent(ref)}`, paymentState);
      if (!payment) return "pending";
      if (payment.domain !== "test" || payment.reference !== ref) throw new SalaryProviderError("mismatch");
      if (payment.channel !== "dedicated_nuban" && payment.authorization?.channel !== "dedicated_nuban") return "unrelated";
      if (payment.status === "abandoned" || payment.status === "reversed") throw new SalaryProviderError("rejected");
      if (payment.status !== "success" && payment.status !== "failed") return "pending";
      const paidAt = payment.paid_at ?? payment.paidAt;
      const receiverAccountNumber = payment.authorization?.receiver_bank_account_number;
      if (payment.currency !== "NGN" || !payment.customer || !receiverAccountNumber) {
        throw new SalaryProviderError(payment.status === "failed" ? "rejected" : "mismatch");
      }
      const binding = {
        providerPaymentId: String(payment.id), reference: payment.reference, amountMinor: BigInt(payment.amount),
        providerCustomerCode: payment.customer.customer_code, receiverAccountNumber,
      };
      if (payment.status === "failed") {
        const attemptedAt = payment.created_at ?? payment.createdAt;
        if (!attemptedAt || paidAt) throw new SalaryProviderError("rejected");
        return { ...binding, status: "failed", attemptedAt: new Date(attemptedAt) };
      }
      if (!paidAt) throw new SalaryProviderError("mismatch");
      return { ...binding, paidAt: new Date(paidAt), verifiedAt: new Date(), payer: demoBankPayer };
    },
  };
}
