import { createHmac } from "node:crypto";

export type SalaryPayer = {
  environment: string;
  bankCode: string;
  accountNumber: string;
  bankName: string;
};

type SavedPayer = { payerId: string; payerBankName: string };

export function salaryPayerMatcher(secret: string | undefined) {
  if (!secret) return undefined;
  const key = createHmac("sha256", Buffer.from(secret, "base64url")).update("paysplit:salary-payer:key:v1").digest();
  return (customerId: string, payer: SalaryPayer): SavedPayer => ({
    payerId: createHmac("sha256", key)
      .update(JSON.stringify([payer.environment, customerId, payer.bankCode, payer.accountNumber]))
      .digest("hex"),
    payerBankName: payer.bankName,
  });
}

export type PayerMatcher = ReturnType<typeof salaryPayerMatcher>;

export function salaryDecision(savedPayerId: string | null, expected: bigint | null, payerId: string | null, amount: bigint) {
  if (!payerId) return null;
  if (!savedPayerId) return expected === null || expected === amount ? "first_salary" : null;
  if (payerId !== savedPayerId) return null;
  return expected === amount ? "automatic" : "pay_change";
}
