import { describe, expect, it } from "vitest";
import { activeBudget, budgetWithRule, storageAllocation } from "./split-rules.domain.ts";

const percent = (basisPoints: number) => ({ method: "percentage" as const, basisPoints });
const fixed = (amountMinor: string) => ({ method: "fixed" as const, currency: "NGN" as const, amountMinor });
const allocations = (...values: Parameters<typeof storageAllocation>[0][]) => values.map(storageAllocation);

describe("active split budget", () => {
  it("rejects more than 100% or 100% with a positive fixed rule", () => {
    expect(activeBudget(allocations(percent(6000), percent(5000))).overallocated).toBe(true);
    expect(activeBudget(allocations(percent(10000), fixed("100"))).overallocated).toBe(true);
    expect(activeBudget(allocations(percent(10000))).overallocated).toBe(false);
  });

  it("replaces the previous allocation during an amendment", () => {
    const active = [
      { id: "edited", ...storageAllocation(percent(6000)) },
      { id: "other", ...storageAllocation(percent(3000)) },
    ];
    expect(budgetWithRule(active, "edited", percent(7000))).toMatchObject({ basisPoints: 10000, overallocated: false });
  });

  it("reports both totals exactly for mixed budgets, including values above JavaScript's safe integer range", () => {
    expect(activeBudget(allocations(percent(4000), fixed("5000000")))).toEqual({
      basisPoints: 4000, fixedMinor: "5000000", currency: "NGN", overallocated: false,
    });
    expect(activeBudget(allocations(fixed("9007199254740993"), fixed("1"))).fixedMinor).toBe("9007199254740994");
  });
});
