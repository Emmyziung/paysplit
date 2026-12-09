import type { Metadata } from "next";
import Link from "next/link";
import { resendFromAddressAction } from "../../../features/auth/actions";
import { AuthCard } from "../../../features/auth/auth-card";
import { AuthForm } from "../../../features/auth/auth-form";
import { emailField } from "../../../features/auth/fields";

export const metadata: Metadata = { title: "Request a confirmation link" };
export const maxDuration = 90;

export default function ResendConfirmationPage() {
  return (
    <AuthCard title="Request a confirmation link" details="Enter the email address you used to sign up.">
      <AuthForm action={resendFromAddressAction} rows={[[emailField]]} submit="Resend confirmation link"
        footer={<Link href="/sign-in" className="text-link underline">Back to sign in</Link>} />
    </AuthCard>
  );
}
