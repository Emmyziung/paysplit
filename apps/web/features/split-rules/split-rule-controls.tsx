"use client";

import type { SplitRuleView } from "@paysplit/contracts/split-rules";
import { useActionState } from "react";
import { Button } from "../../components/ui/button";
import { manageSplitRule } from "./split-rule-actions";
import { SplitRuleConfirmation } from "./split-rule-confirmation";

export function SplitRuleControls({ rule }: { rule: SplitRuleView }) {
  const [state, action, pending] = useActionState(manageSplitRule.bind(null, rule.id), {});
  if (state.review) return <SplitRuleConfirmation review={state.review} />;
  return (
    <form className="grid gap-3 rounded-2xl border border-border bg-card p-5" action={action} aria-busy={pending}>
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
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    </form>
  );
}
