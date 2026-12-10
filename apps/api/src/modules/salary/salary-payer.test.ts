import { describe, expect, it } from "vitest";
import { salaryDecision, salaryPayerMatcher } from "./salary-payer.ts";

describe("salary payer matching", () => {
  it("keeps string account identifiers stable and scopes them to the customer and environment", () => {
    const match = salaryPayerMatcher(Buffer.alloc(32, 4).toString("base64url"));
    if (!match) throw new Error("Missing test matcher");
    const payer = { bankCode: "00711", accountNumber: "0011", bankName: "Name", environment: "test" };
    const original = match("customer", payer).payerId;
    expect(original).toMatch(/^[0-9a-f]{64}$/);
    expect(match("customer", { ...payer, bankName: "Renamed" }).payerId).toBe(original);
    expect(match("customer", { ...payer, accountNumber: "11" }).payerId).not.toBe(original);
    expect(match("customer", { ...payer, bankCode: "711" }).payerId).not.toBe(original);
    expect(match("customer", { ...payer, environment: "live" }).payerId).not.toBe(original);
    expect(match("different", payer).payerId).not.toBe(original);
  });

  it("checks expected pay independently from the payer identity", () => {
    expect(salaryDecision(null, null, "payer", 1_000n)).toBe("first_salary");
    expect(salaryDecision(null, 2_000n, "payer", 1_000n)).toBeNull();
    expect(salaryDecision("payer", 2_000n, "payer", 1_000n)).toBe("pay_change");
    expect(salaryDecision("payer", 1_000n, "payer", 1_000n)).toBe("automatic");
    expect(salaryDecision("payer", 1_000n, "different", 1_000n)).toBeNull();
  });
});
