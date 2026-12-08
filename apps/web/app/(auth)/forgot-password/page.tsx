import type { Metadata } from "next";
import Link from "next/link";
import { requestRecoveryAction } from "../../../features/auth/actions";
import { AuthCard } from "../../../features/auth/auth-card";
import { AuthForm } from "../../../features/auth/auth-form";
import { emailField } from "../../../features/auth/fields";

export const metadata: Metadata = { title: "Forgot password" };
export const maxDuration = 90;

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Forgot password?" details="Enter the email you use for PaySplit to request a reset link.">
      <AuthForm action={requestRecoveryAction} rows={[[emailField]]} submit="Send reset link"
        footer={<Link href="/sign-in" className="text-link underline">Back to sign in</Link>} />
    </AuthCard>
  );
}
