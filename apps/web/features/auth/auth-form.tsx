"use client";

import Image from "next/image";
import { useActionState, useState, type ReactNode } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { AuthField, type Field } from "./auth-field";
import { initialAuthFormState, type AuthFormState } from "./form-state";

type Action = (state: AuthFormState, form: FormData) => Promise<AuthFormState>;

export function AuthForm({ action, rows = [], submit, children, footer, separateFooter = true, intent, afterSuccess }: {
  action: Action;
  rows?: readonly (readonly Field[])[];
  submit: string;
  children?: ReactNode;
  footer?: ReactNode;
  separateFooter?: boolean;
  intent?: "welcome";
  afterSuccess?: ReactNode;
}) {
  const [result, submitAction, pending] = useActionState(action, initialAuthFormState);
  const [attempted, setAttempted] = useState(false);

  if (afterSuccess && result.status === "success") return (
    <div className="grid justify-items-center gap-3 px-5 pb-6 text-center">
      <p role="status">{result.message}</p>
      {afterSuccess}
    </div>
  );

  return (
    <form action={submitAction} aria-busy={pending} onSubmit={() => setAttempted(true)} onInvalidCapture={() => setAttempted(true)}>
      {intent && <input type="hidden" name="intent" value={intent} />}
      <div className="space-y-4 px-5 pb-4 sm:px-6">
        {rows.map((row) => (
          <div key={row[0].name} className={row.length > 1 ? "grid gap-4 sm:grid-cols-2" : undefined}>
            {row.map((field) => <AuthField key={field.name} field={field} errors={result.fields?.[field.name]} attempted={attempted} />)}
          </div>
        ))}
        {children}
        {result.message && <p role={result.status === "error" ? "alert" : "status"}
          className={result.status === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{result.message}</p>}
      </div>
      {separateFooter && <Image src="/brand/auth-divider.svg" alt="" width={540} height={25} className="block h-auto" />}
      <div className={cn("space-y-3 px-5 pb-6 sm:px-6", !separateFooter && "pt-2")}>
        <Button type="submit" disabled={pending} className="min-h-12 w-full rounded-xl text-base">
          {pending && <BrandLoader label="Please wait" inline />}{submit}
        </Button>
        {footer && <div className="text-center text-base leading-6 text-[#6c6c6c]">{footer}</div>}
      </div>
    </form>
  );
}
