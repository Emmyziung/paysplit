import type { Metadata } from "next";
import Link from "next/link";
import { signInAction } from "../../../features/auth/actions";
import { AuthCard } from "../../../features/auth/auth-card";
import { AuthForm } from "../../../features/auth/auth-form";
import { emailField, passwordField } from "../../../features/auth/fields";

export const metadata: Metadata = { title: "Sign in" };
export const maxDuration = 90;

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const { result } = await searchParams;
  const confirmed = result === "confirmed";
  const details = confirmed ? "Email confirmed. Sign in to continue." : result === "reset" ?
    "Password reset. Sign in with your new password." : result === "closed" ?
      "Your PaySplit account was closed." : "Please enter your details, to log in to your account";

  return (
    <AuthCard title="Welcome back!" details={details} layout="sign-in">
      <AuthForm action={signInAction} rows={[[emailField], [passwordField]]} submit="Sign in"
        intent={confirmed ? "welcome" : undefined}
        footer={<>Don’t have an account? <Link href="/sign-up" className="font-medium text-link underline">Create One</Link></>}>
        <div className="flex justify-end">
          <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-sm font-medium text-link underline">Forgot password?</Link>
        </div>
      </AuthForm>
    </AuthCard>
  );
}
