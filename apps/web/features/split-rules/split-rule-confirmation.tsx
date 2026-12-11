"use client";

import type { splitRuleReview } from "@paysplit/contracts/split-rules";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { useActionState } from "react";
import type { z } from "zod";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { confirmSplitRule } from "./split-rule-actions";
import { ActiveBudget, formatAllocation } from "./split-rule-summary";

export function SplitRuleConfirmation({ review, cancelHref, onCancel }: {
  review: z.infer<typeof splitRuleReview>; cancelHref?: string; onCancel?: () => void;
}) {
  const id = review.current.id;
  const [state, action, pending] = useActionState(confirmSplitRule.bind(null, id), {});
  const button = review.operation === "amend" ? "Confirm change" : review.operation === "resume" ? "Confirm resumption" : "Confirm activation";
  return (
    <form action={action} className="grid gap-4" aria-busy={pending}>
      <input type="hidden" name="reviewId" value={review.reviewId} />
      <dl className="grid gap-3 wrap-anywhere sm:grid-cols-2">
        <div><dt className="text-sm text-muted-foreground">Rule</dt><dd>{review.proposed.name}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Destination</dt><dd>{review.proposed.destination.name} · {review.proposed.destination.category}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Allocation</dt><dd>{formatAllocation(review.proposed.allocation)}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Priority</dt><dd>{review.proposed.priority}</dd></div>
      </dl>
      {review.operation === "amend" && <p>Current instruction {formatAllocation(review.current.allocation)} at priority {review.current.priority}.</p>}
      <div className="grid gap-3 rounded-lg bg-muted/50 p-3 text-sm sm:grid-cols-2">
        <div><h3 className="font-semibold">Before confirmation</h3><ActiveBudget value={review.activeBefore} /></div>
        <div><h3 className="font-semibold">After confirmation</h3><ActiveBudget value={review.activeAfter} /></div>
      </div>
      {review.activeAfter.basisPoints > 0 && review.activeAfter.fixedMinor !== "0" && (
        <p className="text-sm text-muted-foreground">Affordability depends on the salary received.</p>
      )}
      {review.requiresPassword && <div className="space-y-2">
        <Label htmlFor="rule-password">Current password</Label>
        <Input id="rule-password" name="password" type="password" autoComplete="current-password" maxLength={72} required />
      </div>}
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-4">
        {onCancel ? <Button type="button" variant="link" className="min-h-11" onClick={onCancel}>Cancel</Button>
          : <Link href={cancelHref ?? `/split-rules/${id}`} className="inline-flex min-h-11 items-center px-2 text-link">Cancel</Link>}
        <Button type="submit" disabled={pending}>
          {pending && <BrandLoader label="Confirming…" inline />}{button}
        </Button>
      </div>
    </form>
  );
}
