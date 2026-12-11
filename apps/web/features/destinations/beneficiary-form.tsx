"use client";

import { beneficiaryCategory, type DestinationView } from "@paysplit/contracts/destinations";
import { useActionState, useState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { changeBeneficiaryBank, removeBeneficiary, saveBeneficiary } from "./beneficiary-actions";

export type Beneficiary = Extract<DestinationView, { kind: "beneficiary" }>;
export type Bank = Beneficiary["bank"];

const panel = "grid gap-5 rounded-2xl border border-border bg-card p-5 sm:p-8";
const select = "h-11 w-full rounded-lg px-3 text-base";

function AccountFields({ banks }: { banks: Bank[] }) {
  const [bank, setBank] = useState("");
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor="beneficiary-bank">Bank</Label>
        <select id="beneficiary-bank" name="bank" required className={select} value={bank} onChange={(event) => setBank(event.target.value)}>
          <option value="">Select bank</option>
          {banks.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="beneficiary-account">Account number</Label>
        <Input id="beneficiary-account" name="accountNumber" required inputMode="numeric" pattern="[0-9]{10}" maxLength={10}
          autoComplete="off" aria-describedby={bank === "057" ? "beneficiary-example" : undefined} />
        {bank === "057" && <p id="beneficiary-example" className="text-sm text-muted-foreground">Test account number 1000000001</p>}
      </div>
    </div>
  );
}

function AccountSummary({ recipient }: { recipient: Pick<Beneficiary, "bank" | "maskedAccountNumber" | "accountName"> }) {
  return <p className="break-words rounded-lg border border-border bg-muted/50 p-3 text-sm">
    <strong>{recipient.accountName}</strong> · {recipient.bank.name} · {recipient.maskedAccountNumber}
  </p>;
}

export function BeneficiaryForm({ banks, beneficiary }: { banks: Bank[]; beneficiary?: Beneficiary }) {
  const [state, action, pending] = useActionState(saveBeneficiary.bind(null, beneficiary?.id ?? null), {});
  const [name, setName] = useState(beneficiary?.name ?? "");
  const [category, setCategory] = useState<string>(beneficiary?.category ?? "");
  const [narration, setNarration] = useState(beneficiary?.narration ?? "");
  return (
    <form className={beneficiary ? panel : "grid gap-5"} action={action} aria-busy={pending} onReset={(event) => event.preventDefault()}>
      {beneficiary && <input type="hidden" name="revision" value={beneficiary.revision} />}
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="beneficiary-name">Beneficiary name</Label>
          <Input id="beneficiary-name" name="name" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="beneficiary-category">Category</Label>
          <select id="beneficiary-category" name="category" required className={select} key={state.lookup?.lookupId ?? "entry"} value={category}
            onChange={(event) => setCategory(event.target.value)}>
            <option value="">Select category</option>
            {beneficiaryCategory.options.map((item) => <option key={item}>{item}</option>)}
          </select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="beneficiary-narration">Payment narration (optional)</Label>
        <Input id="beneficiary-narration" name="narration" maxLength={240} value={narration}
          onChange={(event) => setNarration(event.target.value)} />
      </div>
      {!beneficiary && (state.lookup ? <>
        <input type="hidden" name="lookupId" value={state.lookup.lookupId} />
        <div role="status"><AccountSummary recipient={state.lookup} /></div>
        <Button type="submit" name="intent" value="reset" variant="link" disabled={pending} formNoValidate>Use another account</Button>
      </> : <><AccountFields banks={banks} /><Button type="submit" disabled={pending} name="intent" value="lookup">
        {pending && <BrandLoader label="Looking up account…" inline />}Look up account
      </Button></>)}
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {(beneficiary || state.lookup) && <div className={beneficiary ? "grid gap-3 sm:flex sm:justify-end" : "grid grid-cols-2 gap-3"}>
        <Button type="submit" name="intent" value="save" disabled={pending} variant="outline">Save Beneficiary</Button>
        {!beneficiary && <Button type="submit" name="intent" value="rule" disabled={pending}>Save and create rule</Button>}
      </div>}
      {pending && (beneficiary || state.lookup) && <BrandLoader label="Updating Beneficiary…" inline />}
    </form>
  );
}

export function BankChangeForm({ banks, beneficiary }: { banks: Bank[]; beneficiary: Beneficiary }) {
  const [state, action, pending] = useActionState(changeBeneficiaryBank.bind(null, beneficiary.id), {});
  return (
    <form className={panel} action={action} aria-busy={pending}>
      <input type="hidden" name="revision" value={beneficiary.revision} />
      {state.review ? <>
        <input type="hidden" name="reviewId" value={state.review.reviewId} />
        <div><h2 className="mb-2 font-medium">Current account</h2><AccountSummary recipient={state.review.current} /></div>
        <div><h2 className="mb-2 font-medium">New account</h2><AccountSummary recipient={state.review.proposed} /></div>
        {state.review.pausesRule && <p>{`Confirming the change pauses “${state.review.pausesRule.name}”.`}</p>}
        <div className="space-y-2">
          <Label htmlFor="bank-change-password">Current password</Label>
          <Input id="bank-change-password" name="password" type="password" autoComplete="current-password" required maxLength={72} />
        </div>
        <Button type="submit" name="intent" value="confirm" disabled={pending}>Confirm bank change</Button>
      </> : state.lookup ? <>
        <input type="hidden" name="lookupId" value={state.lookup.lookupId} />
        <div role="status"><AccountSummary recipient={state.lookup} /></div>
        <Button type="submit" name="intent" value="review" disabled={pending}>Review bank change</Button>
      </> : <>
        <AccountFields banks={banks} />
        <Button type="submit" name="intent" value="lookup" disabled={pending}>Look up account</Button>
      </>}
      {(state.lookup || state.review) && <Button type="submit" name="intent" value="reset" variant="link" formNoValidate disabled={pending}>Use another account</Button>}
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {pending && <BrandLoader label="Checking bank details…" inline />}
    </form>
  );
}

export function RemoveBeneficiaryForm({ beneficiary }: { beneficiary: Beneficiary }) {
  const [state, action, pending] = useActionState(removeBeneficiary.bind(null, beneficiary.id), {});
  return (
    <details className="rounded-xl bg-field px-4 py-3">
      <summary className="cursor-pointer font-medium text-destructive">Remove Beneficiary</summary>
      <form action={action} className="mt-4 grid justify-items-start gap-3" aria-busy={pending}>
        <p className="text-sm text-muted-foreground">
          {beneficiary.linkedRule ? `This will also archive “${beneficiary.linkedRule.name}”.` : "This Beneficiary will be removed from your list."}
        </p>
        <input type="hidden" name="revision" value={beneficiary.revision} />
        {beneficiary.linkedRule && <>
          <input type="hidden" name="ruleId" value={beneficiary.linkedRule.id} />
          <input type="hidden" name="ruleRevision" value={beneficiary.linkedRule.revision} />
        </>}
        <Button type="submit" variant="outline" className="border-destructive text-destructive" disabled={pending}>
          {pending && <BrandLoader label="Removing Beneficiary…" inline />}Confirm removal
        </Button>
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      </form>
    </details>
  );
}
