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

  async function read(path: "/bank" | "/bank/resolve", query: Record<string, string>) {
    const url = new URL(path, origin);
    url.search = new URLSearchParams(query).toString();
    return request(url, { headers, redirect: "error", signal: AbortSignal.timeout(8_000) });
  }

  async function supportedBanks() {
    const response = await read("/bank", { country: "nigeria", currency: "NGN", type: "nuban", perPage: "100" });
    if (!response.ok) throw Error("Paystack bank list unavailable");
    const result = bankResponse.parse(await response.json());
    return result.data.filter((bank) => bank.active && verifiedBankCodes.has(bank.code));
  }

  return {
    async banks() {
      return (await supportedBanks()).map(({ code, name }) => ({ code, name }));
    },
    async resolve(code, accountNumber) {
      if (!verifiedBankCodes.has(code)) return null;
      const bank = (await supportedBanks()).find((candidate) => candidate.code === code);
      if (!bank) return null;
      const response = await read("/bank/resolve", { bank_code: code, account_number: accountNumber });
      if ([400, 404, 422].includes(response.status)) return null;
      if (!response.ok) throw Error("Paystack account lookup unavailable");
      const result = resolveResponse.parse(await response.json()).data;
      if (result.account_number !== accountNumber || result.bank_id !== bank.id) return null;
      return { bank: { code: bank.code, name: bank.name }, accountNumber, accountName: result.account_name };
    },
  };
}
