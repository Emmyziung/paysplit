import Link from "next/link";
import { changePasswordAction } from "./actions";
import { AuthForm } from "./auth-form";
import type { Field } from "./auth-field";

const fields = [
  [{ name: "currentPassword", label: "Current password", type: "password", autoComplete: "current-password" }],
  [{ name: "password", label: "New password", type: "password", autoComplete: "new-password", passwordChecklist: true }],
] as const satisfies readonly (readonly Field[])[];

export function ChangePasswordForm() {
  return (
    <AuthForm action={changePasswordAction} rows={fields} submit="Change password" separateFooter={false}
      footer={<Link href="/forgot-password" className="text-link">Forgot password?</Link>}
      afterSuccess={<Link href="/salary-account" className="text-link">Back to settings</Link>} />
  );
}
