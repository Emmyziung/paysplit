import { z } from "zod";
import { paystackTestKey } from "../../security.ts";

const origin = "https://api.paystack.co";
const verifiedBankCodes = new Set(["057"]);
const bankResponse = z.object({
  status: z.literal(true),
  data: z.array(z.object({
    id: z.int().positive(), code: z.string(), name: z.string().min(1).max(160),
    active: z.boolean(), currency: z.literal("NGN"), type: z.literal("nuban"),
  })),
});
const resolveResponse = z.object({
  status: z.literal(true),
  data: z.object({ account_number: z.string(), account_name: z.string().trim().min(1).max(160), bank_id: z.int().positive() }),
});

type RecipientOperation = "list" | "resolve";
type FailureReason = "timeout" | "network" | "http" | "response";

export class RecipientProviderUnavailable extends Error {
  readonly operation: RecipientOperation;
  readonly reason: FailureReason;
  readonly upstreamStatus?: number;
  readonly retryAfter?: number;
  readonly returnedJson?: boolean;

  constructor(operation: RecipientOperation, reason: FailureReason, options?: {
    status?: number; retryAfter?: number; returnedJson?: boolean;
  }) {
    super("Paystack recipient service unavailable");
    this.operation = operation;
    this.reason = reason;
    this.upstreamStatus = options?.status;
    this.retryAfter = options?.retryAfter;
    this.returnedJson = options?.returnedJson;
  }

  get detail() {
    return this.upstreamStatus
      ? `Paystack ${this.operation} returned HTTP ${this.upstreamStatus}${this.returnedJson === false ? " with a non-JSON response" : ""}.`
      : this.reason === "response" ? `Paystack ${this.operation} returned an unexpected response.`
        : this.reason === "timeout" ? `Paystack ${this.operation} timed out.`
          : `Paystack ${this.operation} could not be reached.`;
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

export function paystackRecipients(secret: string | undefined, request: typeof fetch = fetch): RecipientProvider | undefined {
  const key = paystackTestKey(secret);
  if (!key) return undefined;
  const headers = { Authorization: `Bearer ${key}`, Accept: "application/json" };
  const cooldowns = new Map<RecipientOperation, { until: number; returnedJson: boolean }>();

  function checkResponse(response: Response, operation: RecipientOperation) {
    if (response.ok) return;
    const returnedJson = Boolean(response.headers.get("content-type")?.includes("application/json"));
    if (response.status !== 429) {
      throw new RecipientProviderUnavailable(operation, "http", { status: response.status, returnedJson });
    }
    const now = Date.now();
    const retryAfter = retryDelay(response.headers, now);
    cooldowns.set(operation, { until: now + retryAfter * 1000, returnedJson });
    throw new RecipientProviderUnavailable(operation, "http", { status: 429, retryAfter, returnedJson });
  }


  function checkCooldown(operation: RecipientOperation) {
    const now = Date.now();
    const cooldown = cooldowns.get(operation);
    if (cooldown && cooldown.until > now) {
      throw new RecipientProviderUnavailable(operation, "http", {
        status: 429, retryAfter: Math.ceil((cooldown.until - now) / 1000), returnedJson: cooldown.returnedJson,
      });
    }
  }

  async function read(path: "/bank" | "/bank/resolve", query: Record<string, string>) {
    const url = new URL(path, origin);
    url.search = new URLSearchParams(query).toString();
    const operation = path === "/bank" ? "list" : "resolve";
    checkCooldown(operation);
    try {
      return await request(url, { headers, redirect: "error", signal: AbortSignal.timeout(operation === "resolve" ? 18_000 : 10_000) });
    } catch (error) {
      throw new RecipientProviderUnavailable(operation, error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network");
    }
  }

  async function supportedBanks() {
    const response = await read("/bank", { country: "nigeria", currency: "NGN", type: "nuban", perPage: "100" });
    checkResponse(response, "list");
    const result = bankResponse.safeParse(await response.json().catch(() => undefined));
    if (!result.success) throw new RecipientProviderUnavailable("list", "response");
    return result.data.data.filter((bank) => bank.active && verifiedBankCodes.has(bank.code));
  }

  return {
    async banks() {
      return (await supportedBanks()).map(({ code, name }) => ({ code, name }));
    },
    async resolve(code, accountNumber) {
      if (!verifiedBankCodes.has(code)) return null;
      checkCooldown("resolve");
      const bank = (await supportedBanks()).find((candidate) => candidate.code === code);
      if (!bank) return null;
      const response = await read("/bank/resolve", { bank_code: code, account_number: accountNumber });
      if ([400, 404, 422].includes(response.status)) return null;
      checkResponse(response, "resolve");
      const parsed = resolveResponse.safeParse(await response.json().catch(() => undefined));
      if (!parsed.success) throw new RecipientProviderUnavailable("resolve", "response");
      const result = parsed.data.data;
      if (result.account_number !== accountNumber || result.bank_id !== bank.id) return null;
      return { bank: { code: bank.code, name: bank.name }, accountNumber, accountName: result.account_name };
    },
  };
}
