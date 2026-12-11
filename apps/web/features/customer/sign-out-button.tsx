"use client";

import { useActionState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { signOutAction } from "../auth/actions";
import { initialAuthFormState } from "../auth/form-state";

export function SignOutButton() {
  const [result, action, pending] = useActionState(signOutAction, initialAuthFormState);
  return (
    <form action={action} className="space-y-1 text-right">
      <Button type="submit" variant="outline" disabled={pending}>{pending && <BrandLoader label="Signing out…" inline />}Sign out</Button>
      {result.message && <p role="alert" className="text-sm text-destructive">{result.message}</p>}
    </form>
  );
}
