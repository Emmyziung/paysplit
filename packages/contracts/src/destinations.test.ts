import { describe, expect, it } from "vitest";
import { createDestination, editDestination, lookupAccount, positiveMinor } from "./destinations.ts";
import { allocation, createSplitRule } from "./split-rules.ts";

const destinationId = "eb13fbcb-1797-4bc3-ae96-4f841e4bc469";

describe("destination configuration contract", () => {
  it("requires a name and the correct category, and permits removal of a Wallet target", () => {
    expect(createDestination.safeParse({ kind: "wallet", name: "Reserve", category: "Emergency" }).success).toBe(true);
    expect(createDestination.safeParse({ kind: "wallet", name: "   ", category: "Emergency" }).success).toBe(false);
    expect(createDestination.safeParse({ kind: "wallet", name: "Reserve", category: "Family" }).success).toBe(false);
    expect(editDestination.parse({
      kind: "wallet", revision: 2, name: "Reserve", category: "Emergency", targetMinor: null, description: null,
    })).toMatchObject({ targetMinor: null });
  });

  it("preserves leading zeros and requires a resolved lookup to save a Beneficiary", () => {
    expect(lookupAccount.parse({ bankCode: "058", accountNumber: "0001234567" }).accountNumber).toBe("0001234567");
    expect(lookupAccount.safeParse({ bankCode: "058", accountNumber: 1234567 }).success).toBe(false);
    expect(createDestination.safeParse({ kind: "beneficiary", name: "Rent", category: "Rent", lookupId: destinationId }).success).toBe(true);
    expect(createDestination.safeParse({ kind: "beneficiary", name: "Rent", category: "Rent" }).success).toBe(false);
  });

  it("accepts one kobo and the exact database limit, while rejecting overflow and invalid decimals", () => {
    for (const value of ["1", "9223372036854775807"]) expect(positiveMinor.safeParse(value).success).toBe(true);
    for (const value of ["0", "-1", "1.001", "abc", "9223372036854775808"]) {
      expect(positiveMinor.safeParse(value).success).toBe(false);
    }
  });

  it("requires one allocation method and supports 0.01% to 100%, and priorities 1 to 10", () => {
    for (const basisPoints of [1, 10000]) {
      for (const priority of [1, 10]) {
        expect(createSplitRule.safeParse({
          name: "Savings", destinationId, allocation: { method: "percentage", basisPoints }, priority,
        }).success).toBe(true);
      }
    }
    for (const basisPoints of [0, 10001, 1.1]) {
      expect(allocation.safeParse({ method: "percentage", basisPoints }).success).toBe(false);
    }
    expect(allocation.safeParse({ method: "fixed", amountMinor: "1", currency: "NGN", basisPoints: 1 }).success).toBe(false);
    expect(allocation.safeParse({ method: "fixed", amountMinor: "1", currency: "USD" }).success).toBe(false);
  });
});
