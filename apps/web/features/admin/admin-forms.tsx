"use client";

import { demoBankUrl, type adminProfile, type adminPayInReview } from "@paysplit/contracts/admin";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ComponentProps, type ReactNode, useActionState, useEffect, useState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import type { z } from "zod";
import { Button, buttonVariants } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { AuthField } from "../auth/auth-field";
import { decimalFromMinor, formatNaira } from "../destinations/money";
import { changeAdminPassword, confirmAdminPayIn, resetAdminPassword, reviewAdminPayIn, sendAdminRecovery,
  signInAdmin, updateAdminProfile, verifyAdmin } from "./actions";
import { type AdminFormState, initialAdminFormState } from "./form-state";

const primary = "bg-[#086eb0] text-white hover:bg-[#075e97]";

export function Notice({ state }: { state: AdminFormState }) {
  if (!state.message) return null;
  return <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-sm text-destructive" : "text-sm text-emerald-800"}>{state.message}</p>;
}

function Field({ label, state, ...props }: ComponentProps<typeof Input> & { label: string; name: string; state: AdminFormState }) {
  const error = state.fields?.[props.name]?.[0];
  const id = props.id ?? props.name;
  return <div className="grid gap-2">
    <Label htmlFor={id}>{label}</Label>
    <Input {...props} id={id} required aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} />
    {error && <span id={`${id}-error`} className="text-xs text-destructive">{error}</span>}
  </div>;
}

function MfaField({ state }: { state: AdminFormState }) {
  return <Field label="Authenticator code" name="code" autoComplete="one-time-code" inputMode="numeric" maxLength={6} pattern="[0-9]{6}" state={state} />;
}

function Submit({ pending, children }: { pending: boolean; children: ReactNode }) {
  return <Button disabled={pending} type="submit" className={primary}>{pending && <BrandLoader label="Please wait…" inline />}{children}</Button>;
}

export function AdminSignInForm() {
  const [state, submit, pending] = useActionState(signInAdmin, initialAdminFormState);
  if (state.enrollment) return <AdminMfaForm secret={state.enrollment.secret} />;
  return <form action={submit} className="grid gap-5">
    <AuthField field={{ label: "Email address", name: "email", type: "email", autoComplete: "username", placeholder: "Enter your email" }}
      errors={state.fields?.email} attempted={state.status === "error"} />
    <AuthField field={{ label: "Password", name: "password", type: "password", autoComplete: "current-password", placeholder: "Enter your password" }}
      errors={state.fields?.password} attempted={state.status === "error"} />
    <Link className="justify-self-end text-sm text-link underline" href="/admin/forgot-password">Forgot password?</Link>
    <Notice state={state} />
    <div className="grid border-t border-slate-200 pt-5"><Submit pending={pending}>Sign in</Submit></div>
  </form>;
}

function AdminMfaForm({ secret }: { secret: string | null }) {
  const [state, submit, pending] = useActionState(verifyAdmin, initialAdminFormState);
  return <form action={submit} className="grid gap-5">
    {secret ? <div className="grid gap-2 rounded-lg bg-muted p-4 text-sm"><p>Add this setup key to your authenticator app and enter its six-digit code.</p><code className="break-all font-semibold">{secret}</code></div>
      : <p className="text-sm text-muted-foreground">Enter the six-digit code from your authenticator app.</p>}
    <MfaField state={state} /><Notice state={state} />
    <Submit pending={pending}>Verify and sign in</Submit>
    <a className="text-sm text-link underline" href="/admin/sign-in">Restart sign-in</a>
  </form>;
}

export function AdminRecoveryForm({ reset = false }: { reset?: boolean }) {
  const [state, submit, pending] = useActionState(reset ? resetAdminPassword : sendAdminRecovery, initialAdminFormState);
  return <form action={submit} className="grid gap-5">
    {reset ? <>
      <Field label="New password" name="password" type="password" autoComplete="new-password" state={state} />
      <Field label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" state={state} />
      <MfaField state={state} />
    </> : <Field label="Admin email address" name="email" type="email" autoComplete="username" state={state} />}
    <Notice state={state} />
    <Submit pending={pending}>{reset ? "Reset password" : "Send reset link"}</Submit>
    <Link className="text-sm text-link underline" href={reset ? "/admin/forgot-password" : "/admin/sign-in"}>{reset ? "Request a new link" : "Back to sign in"}</Link>
  </form>;
}

export function AdminSettingsForms({ admin }: { admin: z.infer<typeof adminProfile> }) {
  const [profileState, save, profilePending] = useActionState(updateAdminProfile, initialAdminFormState);
  const [passwordState, change, passwordPending] = useActionState(changeAdminPassword, initialAdminFormState);
  return <div className="grid items-start gap-5">
    <form className="grid gap-5 rounded-xl border border-slate-200 bg-white p-5" action={save}>
      <h2 className="text-lg font-semibold">Profile</h2>
      <p className="break-all text-sm text-muted-foreground">{admin.email}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" name="firstName" autoComplete="given-name" defaultValue={admin.firstName} state={profileState} />
        <Field label="Last name" name="lastName" autoComplete="family-name" defaultValue={admin.lastName} state={profileState} />
      </div>
      <Field label="Phone number" name="phone" type="tel" autoComplete="tel" defaultValue={admin.phone ?? ""} placeholder="+234…" state={profileState} />
      <Notice state={profileState} /><Submit pending={profilePending}>Save profile</Submit>
    </form>
    <form className="grid gap-5 rounded-xl border border-slate-200 bg-white p-5" action={change}>
      <h2 className="text-lg font-semibold">Password</h2>
      <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" state={passwordState} />
      <Field label="New password" name="password" type="password" autoComplete="new-password" state={passwordState} />
      <Field label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" state={passwordState} />
      <MfaField state={passwordState} />
      <Notice state={passwordState} /><Submit pending={passwordPending}>Change password</Submit>
    </form>
  </div>;
}

export function PayInForm({ customerId, available }: { customerId: string; available: boolean }) {
  const [editing, setEditing] = useState(false);
  const [state, submit, pending] = useActionState(reviewAdminPayIn.bind(null, customerId), initialAdminFormState);
  const review = state.review;
  if (review && !editing) return <PayInConfirmation key={review.id} review={review} edit={() => setEditing(true)} />;
  if (!available) return <Link className="text-sm text-link underline" href="/admin/pay-ins">View pending pay-in runs</Link>;
  return <form action={submit} className="grid gap-4" onSubmit={() => setEditing(false)}>
    <Field label="Salary amount in naira" name="amount" inputMode="decimal" state={state} defaultValue={review ? decimalFromMinor(review.amountMinor) : undefined} />
    <Notice state={state} /><Submit pending={pending}>Review test pay-in</Submit>
  </form>;
}

function PayInConfirmation({ review, edit }: { review: z.infer<typeof adminPayInReview>; edit: () => void }) {
  const [state, submit, pending] = useActionState(confirmAdminPayIn.bind(null, review.id), initialAdminFormState);
  const handoff = state.handoff;
  if (handoff) return <div className="grid gap-4">
    <h3 className="font-semibold">Awaiting provider confirmation</h3>
    {handoff.account && <>
      <p className="text-sm text-muted-foreground">Send this transfer in Demo Bank. PaySplit updates the run when verified funds arrive.</p>
      <dl className="grid gap-2 rounded-lg bg-muted p-4 text-sm break-words">
        <dt className="font-medium">Bank</dt><dd>{handoff.account.bankName}</dd>
        <dt className="font-medium">Account name</dt><dd>{handoff.account.accountName}</dd>
        <dt className="font-medium">Account number</dt><dd><CopyValue value={handoff.account.accountNumber} label="Copy account number" /></dd>
        <dt className="font-medium">Amount</dt><dd><CopyValue value={decimalFromMinor(handoff.amountMinor)} label="Copy amount" /></dd>
      </dl>
      <a href={demoBankUrl} target="_blank" rel="noopener noreferrer" className={`${buttonVariants()} ${primary}`}>Open Paystack Demo Bank</a>
    </>}
    <Link className={buttonVariants({ variant: "outline" })} href={`/admin/pay-ins/${handoff.runId}`}>View pay-in run</Link>
  </div>;

  return <form action={submit} className="grid gap-4">
    <div className="rounded-lg bg-muted p-4 text-sm">
      <p className="font-semibold">{formatNaira(review.amountMinor)} to {review.account.bankName ?? "Test Bank"} •••• {review.account.last4}</p>
      {review.rules.length ? <ul className="mt-2 list-inside list-disc">
        {review.rules.map(rule => <li key={rule.id}>{rule.priority}. {rule.destinationName} · {rule.fixedMinor ? formatNaira(rule.fixedMinor) : `${(rule.basisPoints ?? 0) / 100}%`}</li>)}
      </ul> : <p className="mt-2">This customer has no active rules.</p>}
    </div>
    <Field label="Current admin password" name="password" type="password" autoComplete="current-password" state={state} />
    <MfaField state={state} /><Notice state={state} />
    <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={edit}>Edit amount</Button><Submit pending={pending}>Confirm test pay-in</Submit></div>
  </form>;
}

function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return <div className="flex flex-wrap items-center gap-2">
    <span className="select-all tabular-nums">{value}</span>
    <Button type="button" variant="outline" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setCopied(true); } catch { setCopied(false); }
    }}>{label}</Button>
    {copied && <span role="status">Copied</span>}
  </div>;
}

export function RefreshRun({ pending }: { pending: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!pending) return;
    let refreshes = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
      refreshes++;
      if (refreshes === 12) clearInterval(timer);
    }, 15_000);
    return () => clearInterval(timer);
  }, [pending, router]);
  return <Button type="button" variant="outline" onClick={() => router.refresh()}>Refresh status</Button>;
}
