import type { Allocation, RuleBudget } from "@paysplit/contracts/split-rules";

export interface StoredAllocation {
  fixedMinor: bigint | null;
  basisPoints: number | null;
}

export function storageAllocation(allocation: Allocation): StoredAllocation {
  return allocation.method === "fixed"
    ? { fixedMinor: BigInt(allocation.amountMinor), basisPoints: null }
    : { fixedMinor: null, basisPoints: allocation.basisPoints };
}

export function activeBudget(rules: readonly StoredAllocation[]): RuleBudget {
  let basisPoints = 0;
  let fixedMinor = 0n;
  for (const rule of rules) {
    basisPoints += rule.basisPoints ?? 0;
    fixedMinor += rule.fixedMinor ?? 0n;
  }
  return {
    basisPoints,
    fixedMinor: fixedMinor.toString(),
    currency: "NGN",
    overallocated: basisPoints > 10000 || (basisPoints === 10000 && fixedMinor > 0n),
  };
}

export function budgetWithRule(
  active: readonly (StoredAllocation & { id: string })[], ruleId: string, allocation: Allocation,
): RuleBudget {
  const others = active.filter((rule) => rule.id !== ruleId);
  return activeBudget([...others, storageAllocation(allocation)]);
}
