"use client";

import type { SplitRuleView } from "@paysplit/contracts/split-rules";
import { type ReactNode, useActionState, useState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { CustomerDialog } from "../customer/customer-dialog";
import { manageSplitRule } from "./split-rule-actions";
import { SplitRuleConfirmation } from "./split-rule-confirmation";

export function SplitRuleControls({ rule, children }: { rule: SplitRuleView; children: ReactNode }) {
  const [state, action, pending] = useActionState(manageSplitRule.bind(null, rule.id), {});
  const [dismissedReview, setDismissedReview] = useState<string>();
  if (state.review && state.review.reviewId !== dismissedReview) {
    const review = state.review;
    const dismiss = () => setDismissedReview(review.reviewId);
    return <CustomerDialog key="review" title="Review split rule" onDismiss={dismiss}>
      <SplitRuleConfirmation review={review} onCancel={dismiss} />
    </CustomerDialog>;
  }

  return (
    <CustomerDialog key="detail" title={rule.name} closeHref="/split-rules" closeLabel="Back to Split Rules">
      {children}
      <form className="grid gap-3" action={action} aria-busy={pending}>
        <input type="hidden" name="revision" value={rule.revision} />
        {rule.status === "active" ?
          <Button type="submit" variant="outline" disabled={pending} name="operation" value="pause" className="justify-self-start">Pause rule</Button>
          : rule.activationAllowed && <Button type="submit" disabled={pending}
            name="operation" value={rule.status === "paused" ? "resume" : "activate"} className="justify-self-start">
            {rule.status === "paused" ? "Review resumption" : "Review activation"}
          </Button>}
        <details>
          <summary className="cursor-pointer text-sm text-destructive">Remove rule</summary>
          <p className="my-3 text-sm text-muted-foreground">Remove this instruction from future splits.</p>
          <Button type="submit" variant="outline" disabled={pending} name="operation" value="archive">Confirm removal</Button>
        </details>
        {pending && <BrandLoader label="Updating split rule…" inline />}
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      </form>
    </CustomerDialog>
  );
}
