"use client";

import { useActionState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { updatePhone } from "./onboarding-actions";

export function PhoneForm({ phone }: { phone: string | null }) {
  const [state, action, pending] = useActionState(updatePhone, {});
  const error = state.fields?.phone?.[0];
  return (
    <form action={action} className="grid gap-4" aria-busy={pending}>
      <div className="grid gap-2">
        <Label htmlFor="settings-phone">Phone number</Label>
        <Input id="settings-phone" type="tel" name="phone" autoComplete="tel" defaultValue={phone ?? ""}
          maxLength={40} required aria-invalid={Boolean(error)} aria-describedby={error ? "settings-phone-error" : undefined} />
        {error && <p id="settings-phone-error" role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button className="min-h-12" disabled={pending}>{pending && <BrandLoader label="Saving phone number…" inline />}Save phone number</Button>
    </form>
  );
}
