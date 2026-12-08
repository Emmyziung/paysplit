import type { Allocation, RuleBudget } from "@paysplit/contracts/split-rules";
import { decimalFromMinor, formatNaira } from "../destinations/money";

export function formatAllocation(allocation: Allocation) {
  return allocation.method === "fixed" ? formatNaira(allocation.amountMinor)
    : `${decimalFromMinor(String(allocation.basisPoints)).replace(/\.00$/, "")}%`;
}

export function ActiveBudget({ value }: { value: RuleBudget }) {
  return <p>Active allocation {decimalFromMinor(String(value.basisPoints)).replace(/\.00$/, "")}% + {formatNaira(value.fixedMinor)}</p>;
}
