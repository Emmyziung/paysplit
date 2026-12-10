import { expect, it } from "vitest";
import { calculateAllocations } from "./allocation.ts";

it("rounds percentages down and still evaluates payable rules after a skip", () => {
  const rules = [
    { destinationKind: "wallet", fixedMinor: null, basisPoints: 1 },
    { destinationKind: "wallet", fixedMinor: null, basisPoints: 3_333 },
    { destinationKind: "beneficiary", fixedMinor: 1n, basisPoints: null },
    { destinationKind: "wallet", fixedMinor: 68n, basisPoints: null },
  ];
  const split = calculateAllocations(101n, 101n, rules);
  expect(split.outcomes.map(({ actual, reason }) => [actual, reason])).toEqual([
    [0n, "rounded_to_zero"], [33n, null], [0n, "beneficiary_unavailable"], [68n, null],
  ]);
  expect(split).toMatchObject({ status: "partial", allocated: 101n, remainder: 0n });
});
