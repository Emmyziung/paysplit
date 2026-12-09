import type { Metadata } from "next";
import Link from "next/link";
import { registerAction } from "../../../features/auth/actions";
import { AuthCard } from "../../../features/auth/auth-card";
import { AuthForm } from "../../../features/auth/auth-form";
import { emailField, nameFields, signupPasswordFields } from "../../../features/auth/fields";

export const metadata: Metadata = { title: "Create an account" };
export const maxDuration = 90;

export default function SignUpPage() {
  return (
    <AuthCard title="Create an account" details="Enter your email to create account" layout="sign-up">
      <AuthForm action={registerAction} rows={[nameFields, [emailField], ...signupPasswordFields]} submit="Create account"
        footer={<>Already have an account? <Link href="/sign-in" className="font-medium text-link underline">Sign in</Link></>} />
    </AuthCard>
  );
}
