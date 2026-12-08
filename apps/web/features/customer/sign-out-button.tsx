"use client";

import { useActionState } from "react";
import { Button } from "../../components/ui/button";
import { signOutAction } from "../auth/actions";
import { initialAuthFormState } from "../auth/form-state";

export function SignOutButton() {
  const [result, action, pending] = useActionState(signOutAction, initialAuthFormState);
  return (
    <form action={action} className="space-y-1 text-right">
      <Button type="submit" variant="outline" disabled={pending}>{pending ? "Signing out…" : "Sign out"}</Button>
      {result.message && <p role="alert" className="text-sm text-destructive">{result.message}</p>}
    </form>
  );
}
