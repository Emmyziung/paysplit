import { z } from "zod";
import { paystackTestKey } from "../../security.ts";

const recipient = z.object({
  domain: z.literal("test"),
  currency: z.literal("NGN"),
  active: z.literal(true),
  type: z.literal("nuban"),
  id: z.int().positive(),
  recipient_code: z.string().regex(/^RCP_[a-zA-Z0-9]+$/),
  details: z.object({ account_number: z.string(), bank_code: z.string(), account_name: z.string().trim().min(1).max(160).nullish() }),
});
const transfer = z.object({
  domain: z.literal("test"),
  currency: z.literal("NGN"),
  source: z.literal("balance"),
  reference: z.string(),
  amount: z.int().positive(),
  transfer_code: z.string().regex(/^TRF_[a-zA-Z0-9]+$/),
  status: z.string().min(1),
  recipient: z.union([z.int().positive(), z.object({ id: z.int().positive(), recipient_code: z.string() })]),
  fee_charged: z.int().nonnegative().nullish(),
});
const accepted = z.object({ status: z.literal(true), data: z.unknown() });
const refusal = z.object({ status: z.literal(false), message: z.string() });

export const minimumPayoutMinor = 5_000n;
export const maximumPayoutMinor = 1_000_000_000n;
export const sandboxPayoutBank = { code: "057", name: "Zenith Bank (Paystack sandbox)", accountNumber: "1000000001" } as const;

export type PayoutRecipient = { id: number; code: string; accountName?: string };
export type VerifiedPayout = {
  reference: string; amountMinor: bigint; code: string; recipientId: number; recipientCode?: string;
  status: string; merchantFeeMinor: bigint | null;
};

export class PaystackPayoutError extends Error {
  readonly disposition: "uncertain" | "refused" | "mismatch";

  constructor(disposition: "uncertain" | "refused" | "mismatch") {
    super("Paystack Test Mode payout could not be confirmed");
    this.disposition = disposition;
  }
}

export interface PayoutProvider {
  recipient(bankCode: string, account: { accountNumber: string; accountName: string }): Promise<PayoutRecipient>;
  submit(reference: string, amountMinor: bigint, recipient: PayoutRecipient): Promise<string>;
  verify(reference: string): Promise<VerifiedPayout | null>;
}

export function paystackPayouts(secret: string | undefined, request: typeof fetch = fetch): PayoutProvider | undefined {
  const key = paystackTestKey(secret);
  if (!key) return undefined;
  async function call(path: string, body?: Record<string, string | number>) {
    try {
      const response = await request(new URL(path, "https://api.paystack.co"), {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${key}`, Accept: "application/json", "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error", signal: AbortSignal.timeout(8_000),
      });
      return { response, payload: await response.json() as unknown };
    } catch {
      throw new PaystackPayoutError("uncertain");
    }
  }
  function data(result: Awaited<ReturnType<typeof call>>) {
    const envelope = accepted.safeParse(result.payload);
    if (!result.response.ok || !envelope.success) throw new PaystackPayoutError("uncertain");
    return envelope.data.data;
  }

  return {
    async recipient(bankCode, { accountNumber, accountName }) {
      if (bankCode !== sandboxPayoutBank.code || accountNumber !== sandboxPayoutBank.accountNumber) {
        throw new PaystackPayoutError("refused");
      }
      const result = await call("/transferrecipient", {
        name: accountName, account_number: accountNumber, bank_code: bankCode, currency: "NGN", type: "nuban",
      });
      const match = recipient.safeParse(data(result));
      if (!match.success || match.data.details.account_number !== accountNumber || match.data.details.bank_code !== bankCode) {
        throw new PaystackPayoutError("mismatch");
      }
      return { id: match.data.id, code: match.data.recipient_code, accountName: match.data.details.account_name ?? undefined };
    },
    async submit(reference, amountMinor, destination) {
      if (amountMinor < minimumPayoutMinor || amountMinor > maximumPayoutMinor) throw new PaystackPayoutError("refused");
      const result = await call("/transfer", {
        source: "balance", amount: Number(amountMinor), currency: "NGN", recipient: destination.code,
        reference, reason: "PaySplit sandbox salary split",
      });
      const rejected = refusal.safeParse(result.payload);
      if ([400, 422].includes(result.response.status) && rejected.success &&
          /insufficient|invalid amount|invalid recipient|transfer limit|minimum transfer|maximum transfer/i.test(rejected.data.message)) {
        throw new PaystackPayoutError("refused");
      }
      const match = transfer.safeParse(data(result));
      if (!match.success || match.data.reference !== reference || BigInt(match.data.amount) !== amountMinor ||
          (typeof match.data.recipient === "number" ? match.data.recipient : match.data.recipient.id) !== destination.id) {
        throw new PaystackPayoutError("mismatch");
      }
      return match.data.transfer_code;
    },
    async verify(reference) {
      const result = await call(`/transfer/verify/${encodeURIComponent(reference)}`);
      const missing = refusal.safeParse(result.payload);
      if ([400, 404].includes(result.response.status) && missing.success &&
          /^(transfer not found|transfer reference not found|no transfer found( for (this|the) reference)?)([.!])?$/i.test(missing.data.message.trim())) return null;
      const match = transfer.safeParse(data(result));
      if (!match.success || match.data.reference !== reference) throw new PaystackPayoutError("mismatch");
      const { data: item } = match;
      return {
        reference, amountMinor: BigInt(item.amount), code: item.transfer_code, status: item.status,
        recipientId: typeof item.recipient === "number" ? item.recipient : item.recipient.id,
        recipientCode: typeof item.recipient === "number" ? undefined : item.recipient.recipient_code,
        merchantFeeMinor: item.fee_charged == null ? null : BigInt(item.fee_charged),
      };
    },
  };
}
