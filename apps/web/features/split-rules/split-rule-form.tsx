"use client";

import type { SplitRuleView } from "@paysplit/contracts/split-rules";
import Image from "next/image";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { useActionState, useState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button, buttonVariants } from "../../components/ui/button";
import { FieldSkeleton } from "../../components/ui/field-skeleton";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { CustomerDialog } from "../customer/customer-dialog";
import { decimalFromMinor } from "../destinations/money";
import { saveSplitRule } from "./split-rule-actions";
import { SplitRuleConfirmation } from "./split-rule-confirmation";

const priorities = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const selectClass = "min-h-12 w-full min-w-0 rounded-lg px-3 text-base";
const kinds = [
  { value: "wallet", title: "Move to Wallet", detail: "Internal budget or savings.", icon: "/customer/rule-wallet.png" },
  { value: "beneficiary", title: "Send to Beneficiary", detail: "External bank payout.", icon: "/customer/rule-beneficiary.png" },
] as const;

export function SplitRuleFieldsSkeleton() {
  return <div className="grid gap-5" aria-busy="true">
    <p className="sr-only" role="status">Loading destinations…</p>
    <FieldSkeleton label="Rule name" value="e.g. Monthly savings" />
    <div>
      <p className="mb-2 text-sm font-medium">Destination type</p>
      <div className="grid gap-2 sm:grid-cols-2">{kinds.map((choice) =>
        <div key={choice.value} className="flex min-h-14 min-w-0 items-center gap-2 rounded-lg bg-field px-2 py-2 text-sm">
          <Image src={choice.icon} alt="" width={42} height={42} className="shrink-0" />
          <span className="min-w-0 flex-1"><strong className="block font-medium">{choice.title}</strong>
            <span className="text-xs text-muted-foreground">{choice.detail}</span></span>
          <span className="size-5 shrink-0 rounded-full border border-border" aria-hidden="true" />
        </div>)}</div>
    </div>
    <FieldSkeleton label="Destination" boxClass="min-h-12 rounded-lg bg-field" />
    <div>
      <p className="mb-2 text-sm font-medium">Allocation method &amp; value</p>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-2">
        <FieldSkeleton label="" value="Fixed" boxClass="min-h-12 rounded-lg bg-field" />
        <FieldSkeleton label="" value="Amount in naira" />
      </div>
    </div>
    <FieldSkeleton label="Priority" value="1" boxClass="min-h-12 rounded-lg bg-field" />
    <span className="primary-action inline-flex min-h-11 items-center justify-center justify-self-end rounded-lg px-4 text-sm font-medium">Save draft</span>
  </div>;
}

export function SplitRuleForm({ destinations, selected, rule, canActivate = false }: {
  destinations: { id: string; name: string; kind: "wallet" | "beneficiary" }[];
  selected?: string;
  rule?: SplitRuleView;
  canActivate?: boolean;
}) {
  const [state, action, pending] = useActionState(saveSplitRule.bind(null, rule?.id ?? null), {});
  const [name, setName] = useState(rule?.name ?? "");
  const [destination, setDestination] = useState(rule?.destination.id ?? selected ?? "");
  const [kind, setKind] = useState(() => rule?.destination.kind ?? destinations.find((choice) => choice.id === selected)?.kind
    ?? destinations[0]?.kind ?? "wallet");
  const [method, setMethod] = useState<string>(rule?.allocation.method ?? "fixed");
  const [amount, setAmount] = useState(rule ? decimalFromMinor(rule.allocation.method === "fixed"
    ? rule.allocation.amountMinor : String(rule.allocation.basisPoints)) : "");
  const [priority, setPriority] = useState(String(rule?.priority ?? 1));

  if (state.review) {
    const detailHref = rule ? `/split-rules/${rule.id}` : "/split-rules";
    return (
      <CustomerDialog key="review" title="Review split rule" closeHref={detailHref}>
        <SplitRuleConfirmation review={state.review} cancelHref={detailHref} />
      </CustomerDialog>
    );
  }

  if (state.savedDraftId) {
    return (
      <CustomerDialog key="saved" title="Draft saved" closeHref="/split-rules">
        <p role="alert">{state.error}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <Link href="/split-rules" className={buttonVariants({ variant: "outline" })}>Back to Split Rules</Link>
          <Link href={`/split-rules/${state.savedDraftId}`} className={buttonVariants()}>Open saved draft</Link>
        </div>
      </CustomerDialog>
    );
  }

  const form = (
    <form action={action} onReset={(event) => event.preventDefault()} className="grid gap-5" aria-busy={pending}>
      {rule && <input type="hidden" name="revision" value={rule.revision} />}
      <div className="space-y-2">
        <Label htmlFor="rule-name">Rule name</Label>
        <Input id="rule-name" name="name" required maxLength={80} placeholder="e.g. Monthly savings" value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Destination type</legend>
        {kinds.map((choice) => (
          <label key={choice.value} className="flex min-h-14 min-w-0 cursor-pointer items-center gap-2 rounded-lg bg-field px-2 py-2 text-sm">
            <Image src={choice.icon} alt="" width={42} height={42} className="shrink-0" />
            <span className="min-w-0 flex-1"><strong className="block font-medium">{choice.title}</strong><span className="text-xs text-muted-foreground">{choice.detail}</span></span>
            <input type="radio" name="destinationType" value={choice.value} className="size-5 shrink-0 accent-ring" checked={kind === choice.value}
              onChange={() => { setKind(choice.value); setDestination(""); }} />
          </label>
        ))}
      </fieldset>
      <div className="space-y-2">
        <Label htmlFor="rule-destination">Destination</Label>
        <select id="rule-destination" name="destination" required className={selectClass} value={destination}
          onChange={(event) => setDestination(event.target.value)}>
          <option value="">{kind === "wallet" ? "Select Wallet" : "Select Beneficiary"}</option>
          {destinations.filter((item) => item.kind === kind).map((item) => <option key={item.id} value={item.id}>{item.name} ({item.kind})</option>)}
        </select>
      </div>
      <fieldset className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-2">
        <legend className="mb-2 text-sm font-medium">Allocation method &amp; value</legend>
        <Label htmlFor="rule-method" className="sr-only">Allocation method</Label>
        <select id="rule-method" name="method" className={`${selectClass} max-sm:px-2 max-sm:text-sm`} value={method} onChange={(event) => setMethod(event.target.value)}>
          <option value="fixed">Fixed</option><option value="percentage">Percentage</option>
        </select>
        <Label htmlFor="rule-amount" className="sr-only">{method === "fixed" ? "Amount (₦)" : "Percentage (%)"}</Label>
        <Input id="rule-amount" name="amount" inputMode="decimal" required maxLength={24}
          placeholder={method === "fixed" ? "Amount in naira" : "Percentage"} value={amount} onChange={(event) => setAmount(event.target.value)} />
      </fieldset>
      <div className="space-y-2">
        <Label htmlFor="rule-priority">Priority</Label>
        <select id="rule-priority" name="priority" className={selectClass} value={priority} onChange={(event) => setPriority(event.target.value)}>
          {priorities.map((value) => <option key={value}>{value}</option>)}
        </select>
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {pending && <BrandLoader label="Preparing split rule…" inline />}
      <div className="flex flex-wrap justify-end gap-3">
        <Button name="intent" value="draft" variant={!rule && canActivate ? "outline" : "default"} disabled={pending}>{rule ? "Save changes" : "Save draft"}</Button>
        {!rule && canActivate && <Button name="intent" value="review" disabled={pending}>Review &amp; activate</Button>}
      </div>
    </form>
  );
  return <CustomerDialog title={rule ? "Edit split rule" : "Create split rule"}
    closeHref={rule ? `/split-rules/${rule.id}` : "/split-rules"}>{form}</CustomerDialog>;
}
