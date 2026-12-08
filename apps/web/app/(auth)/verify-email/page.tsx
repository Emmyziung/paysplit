import type { Metadata } from "next";
import Link from "next/link";
import { confirmAction, resendAction } from "../../../features/auth/actions";
import { AuthCard } from "../../../features/auth/auth-card";
import { AuthForm } from "../../../features/auth/auth-form";
import { emailField } from "../../../features/auth/fields";
import { readProof } from "../../../lib/server/auth-cookies";

export const metadata: Metadata = { title: "Verify email" };
export const maxDuration = 90;

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const hasProof = Boolean(await readProof("email"));
  const invalid = !hasProof && (await searchParams).result === "invalid";
  const details = invalid ? "This link is invalid, expired, or already used. Request a fresh link below." : hasProof ?
    "Confirm your email to finish setting up account access." : "Open the confirmation link in your inbox. Request another link below if needed.";
  return (
    <AuthCard title={hasProof ? "Verify your email" : "Please check your email"} details={details} invalid={invalid} layout="email">
      {hasProof && <AuthForm action={confirmAction} submit="Verify email" separateFooter={false} />}
      <AuthForm action={resendAction} rows={[[emailField]]} submit="Resend confirmation link" separateFooter={hasProof}
        footer={<Link href="/sign-in" className="text-link underline">Back to sign in</Link>} />
    </AuthCard>
  );
}
