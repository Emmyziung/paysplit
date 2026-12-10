import { z } from "zod";
import { paystackTestKey } from "../../security.ts";
import { paystackPayouts, sandboxPayoutBank } from "./paystack-payouts.ts";

const resolveUrl = "https://api.paystack.co/bank/resolve";
// Paystack's resolver identifies this dedicated Test Mode bank as code 001 and bank ID 24.
// The public bank list omits this simulator, so list it explicitly in the sandbox.
const testBank = { code: "001", name: "Paystack Test Bank", id: 24 };
const resolveResponse = z.object({
  status: z.literal(true),
  data: z.object({ account_number: z.string(), account_name: z.string().trim().min(1).max(160), bank_id: z.int().positive() }),
});

type FailureReason = "timeout" | "network" | "http" | "response";

export class RecipientProviderUnavailable extends Error {
  readonly operation = "resolve";
  readonly reason: FailureReason;
  readonly upstreamStatus?: number;
  readonly retryAfter?: number;
  readonly returnedJson?: boolean;

  constructor(reason: FailureReason, options?: { status?: number; retryAfter?: number; returnedJson?: boolean }) {
    super("Paystack recipient service unavailable");
    this.reason = reason;
    this.upstreamStatus = options?.status;
    this.retryAfter = options?.retryAfter;
    this.returnedJson = options?.returnedJson;
  }

  get detail() {
    if (this.upstreamStatus) {
      return `Paystack resolve returned HTTP ${this.upstreamStatus}${this.returnedJson === false ? " with a non-JSON response" : ""}.`;
    }
    if (this.reason === "response") return "Paystack resolve returned an unexpected response.";
    if (this.reason === "timeout") return "Paystack resolve timed out.";
    return "Paystack resolve could not be reached.";
  }
}

function retryDelay(headers: Headers, now: number) {
  const retry = headers.get("retry-after");
  if (retry && /^\d+$/.test(retry) && Number.isSafeInteger(Number(retry))) return Math.max(1, Number(retry));
  const date = retry ? Date.parse(retry) : NaN;
  if (Number.isFinite(date)) return Math.max(1, Math.ceil((date - now) / 1000));
  const reset = headers.get("x-ratelimit-reset");
  if (!reset || !/^\d+$/.test(reset)) return 60;
  const seconds = Number(reset);
  if (!Number.isSafeInteger(seconds)) return 60;
  return Math.max(1, seconds > 1_000_000_000 ? seconds - Math.floor(now / 1000) : seconds);
}

export type RecipientBank = { code: string; name: string };
export type ResolvedRecipient = { bank: RecipientBank; accountNumber: string; accountName: string };
export type RecipientProvider = {
  banks(): Promise<RecipientBank[]>;
  resolve(bankCode: string, accountNumber: string): Promise<ResolvedRecipient | null>;
};

export function paystackRecipients(secret: string | undefined, request: typeof fetch = fetch, forPayouts = false): RecipientProvider | undefined {
  const key = paystackTestKey(secret);
  if (!key) return undefined;
  const headers = { Authorization: `Bearer ${key}`, Accept: "application/json" };
  const { id, code, name } = testBank;
  const bank = { code, name };
  const payouts = forPayouts ? paystackPayouts(key, request) : undefined;
  const payoutBank = { code: sandboxPayoutBank.code, name: sandboxPayoutBank.name };
  let cooldown: { until: number; returnedJson: boolean } | undefined;

  async function lookup(accountNumber: string) {
    const now = Date.now();
    if (cooldown && cooldown.until > now) {
      throw new RecipientProviderUnavailable("http", {
        status: 429, retryAfter: Math.ceil((cooldown.until - now) / 1000), returnedJson: cooldown.returnedJson,
      });
    }
    const url = new URL(resolveUrl);
    url.search = new URLSearchParams({ account_number: accountNumber, bank_code: code }).toString();
    try {
      return await request(url, { headers, redirect: "error", signal: AbortSignal.timeout(18_000) });
    } catch (error) {
      throw new RecipientProviderUnavailable(error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network");
    }
  }

  return {
    async banks() { return payouts ? [payoutBank] : [bank]; },
    async resolve(bankCode, accountNumber) {
      if (payouts && bankCode === payoutBank.code && accountNumber === sandboxPayoutBank.accountNumber) {
        try {
          // In this sandbox the recipient API validates the published fixture without spending live-bank resolve quota.
          const result = await payouts.recipient(bankCode, { accountNumber, accountName: "Paystack Sandbox Recipient" });
          if (!result.accountName) throw new RecipientProviderUnavailable("response");
          return { bank: payoutBank, accountNumber, accountName: result.accountName };
        } catch {
          throw new RecipientProviderUnavailable("response");
        }
      }
      if (payouts) return null;
      if (bankCode !== code) return null;
      const response = await lookup(accountNumber);
      if ([400, 404, 422].includes(response.status)) return null;
      if (!response.ok) {
        const returnedJson = Boolean(response.headers.get("content-type")?.includes("application/json"));
        const now = Date.now();
        const retryAfter = response.status === 429 ? retryDelay(response.headers, now) : undefined;
        if (retryAfter) cooldown = { until: now + retryAfter * 1000, returnedJson };
        throw new RecipientProviderUnavailable("http", { status: response.status, returnedJson, retryAfter });
      }
      const parsed = resolveResponse.safeParse(await response.json().catch(() => undefined));
      if (!parsed.success) throw new RecipientProviderUnavailable("response");
      const result = parsed.data.data;
      if (result.account_number !== accountNumber || result.bank_id !== id) return null;
      return { bank, accountNumber, accountName: result.account_name };
    },
  };
}
