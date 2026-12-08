"use client";

import type { SplitRuleView } from "@paysplit/contracts/split-rules";
import { useActionState, useState } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { decimalFromMinor } from "../destinations/money";
import { saveSplitRule } from "./split-rule-actions";
import { SplitRuleConfirmation } from "./split-rule-confirmation";

const priorities = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const selectClass = "h-11 w-full rounded-lg border border-border bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-ring";

export function SplitRuleForm({ destinations, selected, rule }: {
  destinations: { id: string; name: string; kind: "wallet" | "beneficiary" }[]; selected?: string; rule?: SplitRuleView;
}) {
  const [state, action, pending] = useActionState(saveSplitRule.bind(null, rule?.id ?? null), {});
  const [name, setName] = useState(rule?.name ?? "");
  const [destination, setDestination] = useState(rule?.destination.id ?? selected ?? "");
  const [method, setMethod] = useState<string>(rule?.allocation.method ?? "fixed");
  const [amount, setAmount] = useState(rule ? decimalFromMinor(rule.allocation.method === "fixed"
    ? rule.allocation.amountMinor : String(rule.allocation.basisPoints)) : "");
  const [priority, setPriority] = useState(String(rule?.priority ?? 1));
  if (state.review) return <SplitRuleConfirmation review={state.review} />;
  return (
    <form action={action} onReset={(event) => event.preventDefault()} className="grid gap-5 rounded-2xl border border-border bg-card p-5 sm:p-8" aria-busy={pending}>
      {rule && <input type="hidden" name="revision" value={rule.revision} />}
      <div className="space-y-2">
        <Label htmlFor="rule-name">Rule name</Label>
        <Input id="rule-name" name="name" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="rule-destination">Destination</Label>
        <select id="rule-destination" name="destination" required className={selectClass} value={destination}
          onChange={(event) => setDestination(event.target.value)}>
          <option value="">Select a destination</option>
          {destinations.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.kind})</option>)}
        </select>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="rule-method">Allocation method</Label>
          <select id="rule-method" name="method" className={selectClass} value={method} onChange={(event) => setMethod(event.target.value)}>
            <option value="fixed">Fixed amount</option><option value="percentage">Percentage</option>
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="rule-amount">{method === "fixed" ? "Amount (₦)" : "Percentage (%)"}</Label>
          <Input id="rule-amount" name="amount" inputMode="decimal" required maxLength={24} value={amount}
            onChange={(event) => setAmount(event.target.value)} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="rule-priority">Priority</Label>
        <select id="rule-priority" name="priority" className={selectClass} value={priority} onChange={(event) => setPriority(event.target.value)}>
          {priorities.map((value) => <option key={value}>{value}</option>)}
        </select>
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button disabled={pending} className="justify-self-start">{pending ? "Saving…" : rule ? "Save changes" : "Save draft"}</Button>
    </form>
  );
}
