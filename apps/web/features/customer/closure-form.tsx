"use client";

import { useActionState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { closeCustomerAccount } from "./closure-action";

export function ClosureForm() {
  const [error, action, pending] = useActionState(closeCustomerAccount, "");
  return <form action={action} className="grid gap-3">
    <div className="grid gap-2">
      <Label htmlFor="closure-password">Current password</Label>
      <Input id="closure-password" name="currentPassword" type="password" maxLength={72} autoComplete="current-password" required />
    </div>
    <Button type="submit" variant="outline" className="border-destructive text-destructive" disabled={pending}>
      {pending && <BrandLoader label="Closing account…" inline />}Permanently close account
    </Button>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </form>;
}
