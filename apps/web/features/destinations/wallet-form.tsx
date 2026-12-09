"use client";

import { type DestinationView, walletCategory } from "@paysplit/contracts/destinations";
import { useActionState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { decimalFromMinor } from "./money";
import { removeWallet, saveWallet } from "./wallet-actions";
import styles from "./wallet-view.module.css";

type Wallet = Extract<DestinationView, { kind: "wallet" }>;

const descriptor = (name: string, error?: string) => ({
  "aria-invalid": Boolean(error),
  "aria-describedby": error ? `wallet-${name}-error` : undefined,
});

function FieldError({ name, error }: { name: string; error?: string }) {
  return error ? <p id={`wallet-${name}-error`} className="text-sm text-destructive">{error}</p> : null;
}

export function WalletForm({ wallet }: { wallet?: Wallet }) {
  const [state, action, pending] = useActionState(saveWallet.bind(null, wallet?.id ?? null), {});
  const errors = state.fields;
  const values = state.values;
  return (
    <form action={action} aria-busy={pending} className="flex min-w-0 flex-col gap-5">
      {wallet && <input type="hidden" name="revision" value={wallet.revision} />}
      <div className="grid min-w-0 gap-5 sm:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <Label htmlFor="wallet-name">Wallet name</Label>
          <Input id="wallet-name" name="name" maxLength={80} required placeholder="e.g. School fees"
            defaultValue={values?.name ?? wallet?.name ?? ""} {...descriptor("name", errors?.name?.[0])} />
          <FieldError name="name" error={errors?.name?.[0]} />
        </div>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="wallet-category">Category</Label>
          <select id="wallet-category" name="category" required key={values?.category ?? wallet?.category ?? ""} defaultValue={values?.category ?? wallet?.category ?? ""}
            className="h-11 w-full rounded-lg border border-border bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-ring"
            {...descriptor("category", errors?.category?.[0])}>
            <option value="">Select category</option>
            {walletCategory.options.map((category) => <option key={category}>{category}</option>)}
          </select>
          <FieldError name="category" error={errors?.category?.[0]} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="wallet-target">Target amount (₦, optional)</Label>
        <Input id="wallet-target" name="target" inputMode="decimal" maxLength={24} placeholder="e.g. 1500000"
          defaultValue={values?.target ?? (wallet?.targetMinor ? decimalFromMinor(wallet.targetMinor) : "")}
          {...descriptor("target", errors?.target?.[0])} />
        <FieldError name="target" error={errors?.target?.[0]} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="wallet-description">Description (optional)</Label>
        <textarea id="wallet-description" name="description" rows={3} maxLength={240}
          defaultValue={values?.description ?? wallet?.description ?? ""}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-ring"
          {...descriptor("description", errors?.description?.[0])} />
        <FieldError name="description" error={errors?.description?.[0]} />
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {pending && <BrandLoader label="Saving Wallet…" inline />}
      <div className={wallet ? "grid gap-3 sm:flex sm:justify-end" : "grid grid-cols-2 gap-3"}>
        <Button type="submit" variant={wallet ? "default" : "outline"} name="intent" value="save" disabled={pending}>
          Save Wallet
        </Button>
        {!wallet && <Button type="submit" className={styles.brandButton} name="intent" value="rule" disabled={pending}>Save and create rule</Button>}
      </div>
    </form>
  );
}

export function RemoveWalletForm({ wallet }: { wallet: Wallet }) {
  const [state, action, pending] = useActionState(removeWallet.bind(null, wallet.id), {});
  return (
    <details className="rounded-xl bg-white p-5">
      <summary className="cursor-pointer font-medium text-destructive">Remove Wallet</summary>
      <form action={action} className="mt-4 flex flex-col items-start gap-3" aria-busy={pending}>
        <p className="text-sm text-muted-foreground">
          {wallet.linkedRule ? `This will also archive the rule “${wallet.linkedRule.name}”.` : "This Wallet will be removed from your list."}
        </p>
        <input type="hidden" name="revision" value={wallet.revision} />
        {wallet.linkedRule && <>
          <input type="hidden" name="ruleId" value={wallet.linkedRule.id} />
          <input type="hidden" name="ruleRevision" value={wallet.linkedRule.revision} />
        </>}
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
        <Button type="submit" variant="outline" className="border-destructive text-destructive" disabled={pending}>
          {pending && <BrandLoader label="Removing Wallet…" inline />}Confirm removal
        </Button>
      </form>
    </details>
  );
}
