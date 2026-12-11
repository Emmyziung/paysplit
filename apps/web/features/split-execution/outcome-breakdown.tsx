import type { SplitOutcome } from "@paysplit/contracts/split-execution";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { formatNaira } from "../destinations/money";

export const outcomeReasons = {
  insufficient_funds: "Insufficient funds", rounded_to_zero: "Rounds down to ₦0.00",
  beneficiary_unavailable: "Beneficiary payouts unavailable",
  payout_limit: "Amount is outside the supported transfer range",
  authorization_changed: "Eligibility or the approved rule changed",
  provider_approval: "Paystack approval could not be completed",
  provider_refused: "Paystack declined the transfer request",
  provider_failed: "Paystack confirmed the transfer failed",
};

const labels = {
  queued: "Waiting for earlier rules", pending: "Pending", retrying: "Checking with Paystack",
  skipped: "Skipped", successful: "Successful", failed: "Failed", reversed: "Reversed",
};

export function OutcomeBreakdown({ outcomes, preview = false }: { outcomes: readonly SplitOutcome[]; preview?: boolean }) {
  if (outcomes.length === 0) return <p className="text-sm text-muted-foreground">There were no active split rules.</p>;
  return (
    <ol className="grid gap-2" aria-label="Allocation breakdown">
      {outcomes.map((outcome) => (
        <li key={outcome.ruleId} className="grid gap-2 rounded-xl border border-[#dce7ef] bg-white p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs text-muted-foreground">Priority {outcome.priority}</p>
              <h3 className="font-semibold break-words">{outcome.ruleName}</h3>
              <p className="text-sm text-muted-foreground break-words">{outcome.destinationName}</p>
            </div>
            <span className={outcome.reason || (outcome.status !== "successful" && !preview) ? "rounded-full bg-[#fff2dc] px-2.5 py-1 text-xs text-[#714b0e]"
              : "rounded-full bg-[#eaf5ec] px-2.5 py-1 text-xs text-[#27613a]"}>
              {preview ? outcome.reason ? "Skipped" : "Expected" : labels[outcome.status ?? (outcome.reason ? "skipped" : "successful")]}
            </span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <span>Requested <strong>{formatNaira(outcome.requestedMinor)}</strong></span>
            <span>{preview ? "Expected" : "Actual"} <strong>{formatNaira(outcome.actualMinor)}</strong></span>
            {outcome.reason === "insufficient_funds" && outcome.availableMinor &&
              <span>Available <strong>{formatNaira(outcome.availableMinor)}</strong></span>}
          </div>
          {outcome.reason && <p className="text-sm text-muted-foreground">{outcomeReasons[outcome.reason]}</p>}
          {outcome.transactionId && <Link className="text-sm text-link" href={`/transactions?transaction=${
            outcome.destinationKind === "wallet" ? "wallet" : "beneficiary"}:${outcome.transactionId}`}>View transaction</Link>}
        </li>
      ))}
    </ol>
  );
}
