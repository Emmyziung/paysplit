import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { confirmAction, resendAction } from "../../../features/auth/actions";
import { AuthCard } from "../../../features/auth/auth-card";
import { AuthForm } from "../../../features/auth/auth-form";
import { accountApi } from "../../../lib/server/auth-api";
import { confirmationFingerprint, readEmailVerification, readProof } from "../../../lib/server/auth-cookies";

export const metadata: Metadata = { title: "Verify email" };
export const maxDuration = 90;

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const [proof, verification, query] = await Promise.all([readProof("email"), readEmailVerification(), searchParams]);
  const invalid = !proof && query.result === "invalid";
  const pending = verification && "pendingEmail" in verification;
  const confirmed = verification && "confirmedProof" in verification &&
    (proof ? confirmationFingerprint(proof) === verification.confirmedProof : !invalid);
  if (confirmed || (!proof && !pending)) {
    const session = await accountApi.readSession();
    if (session.status === "signed-in") redirect("/dashboard");
    if (confirmed) redirect("/sign-in?result=confirmed");
  }
  const details = invalid ? "This link is invalid, expired, or already used. Request a fresh link to continue." : proof ?
    "Confirm your email to finish setting up account access." : "Open the confirmation link in your inbox.";
  return (
    <AuthCard title={proof ? "Verify your email" : "Please check your email"} details={details} invalid={invalid} layout="email">
      {proof ? <AuthForm action={confirmAction} submit="Verify email" separateFooter={false} /> : pending ?
        <AuthForm action={resendAction} submit="Resend confirmation link" separateFooter={false} /> :
        <p className="px-5 pb-6 text-center"><Link href="/resend-confirmation" className="text-link underline">Request a fresh confirmation link</Link></p>}
    </AuthCard>
  );
}
