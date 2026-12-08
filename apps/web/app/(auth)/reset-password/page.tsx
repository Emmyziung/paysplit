import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "../../../components/ui/button";
import { resetPasswordAction } from "../../../features/auth/actions";
import { AuthCard } from "../../../features/auth/auth-card";
import { AuthForm } from "../../../features/auth/auth-form";
import { newPasswordFields } from "../../../features/auth/fields";
import { readProof } from "../../../lib/server/auth-cookies";

export const metadata: Metadata = { title: "Reset password" };
export const maxDuration = 90;

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const hasProof = Boolean(await readProof("recovery"));
  const invalid = !hasProof && (await searchParams).result === "invalid";
  return (
    <AuthCard title="Reset your password" invalid={invalid} details={hasProof ? "Choose a new password for your PaySplit account." :
      "This link is missing, expired, or already used. Request a fresh link to continue."}>
      {hasProof ? <AuthForm action={resetPasswordAction} rows={newPasswordFields} submit="Save new password"
        footer={<Link href="/forgot-password" className="text-link underline">Request a fresh link</Link>} /> :
        <div className="px-5 pb-6 sm:px-6">
          <Link href="/forgot-password" className={buttonVariants({ className: "w-full" })}>Request a reset link</Link>
        </div>}
    </AuthCard>
  );
}
