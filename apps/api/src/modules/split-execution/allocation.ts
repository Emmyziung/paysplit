export type AllocationRule = {
  destinationKind: string;
  fixedMinor: bigint | null;
  basisPoints: number | null;
};

export function calculateAllocations<T extends AllocationRule>(
  original: bigint, available: bigint, rules: readonly T[], mode: "execution" | "forecast" | "payout" = "execution",
  payoutRule?: (rule: T, amount: bigint) => "beneficiary_unavailable" | "payout_limit" | null,
) {
  let remaining = available < original ? available : original;
  const outcomes = rules.map((rule) => {
    const requested = rule.fixedMinor ?? original * BigInt(rule.basisPoints ?? 0) / 10_000n;
    const availableMinor = remaining;
    const reason = mode === "execution" && rule.destinationKind !== "wallet" ? "beneficiary_unavailable"
      : requested === 0n ? "rounded_to_zero"
      : requested > remaining ? "insufficient_funds"
      : mode === "payout" && rule.destinationKind === "beneficiary" && payoutRule ? payoutRule(rule, requested) : null;
    const actual = reason ? 0n : requested;
    remaining -= actual;
    return { rule, requested, actual, reason, availableMinor };
  });
  const allocated = outcomes.reduce((sum, outcome) => sum + outcome.actual, 0n);
  return { outcomes, allocated, remainder: original - allocated,
    status: allocated === 0n ? "no_allocation" as const
      : outcomes.some(({ reason }) => reason !== null) ? "partial" as const : "successful" as const };
}
