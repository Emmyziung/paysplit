"use client";

import type { OnboardingView } from "@paysplit/contracts/onboarding";
import { useActionState, useState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { saveProfile } from "./onboarding-actions";

const countries = [
  { code: "NG", name: "Nigeria", prefix: "+234" },
  { code: "AR", name: "Argentina", prefix: "+54" },
  { code: "US", name: "United States", prefix: "+1" },
] as const;

export function ProfileForm({ profile, editing }: { profile: OnboardingView["profile"]; editing: boolean }) {
  const [state, action, pending] = useActionState(saveProfile, {});
  const [country, setCountry] = useState<string>(profile.country ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const market = phone.trimStart().startsWith("+") ? undefined : countries.find(({ code }) => code === country);
  const countryError = state.fields?.country?.[0];
  const phoneError = state.fields?.phone?.[0];

  return (
    <form action={action} className="flex flex-col gap-4 sm:min-h-[448px] sm:gap-5" aria-busy={pending}>
      <div className="space-y-1.5">
        <Label htmlFor="profile-country">Country</Label>
        <select id="profile-country" name="country" required autoComplete="country" value={country}
          onChange={(event) => setCountry(event.target.value)}
          aria-invalid={Boolean(countryError)} aria-describedby={countryError ? "country-error" : undefined}
          className="min-h-12 w-full rounded-xl border border-border bg-background px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring aria-invalid:border-destructive sm:min-h-[60px]">
          <option value="" disabled>Choose your country</option>
          {countries.map(({ code, name }) => <option value={code} key={code}>{name}</option>)}
        </select>
        {countryError && <p id="country-error" className="text-sm text-destructive">{countryError}</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="profile-phone">Mobile phone number</Label>
        <div className="flex rounded-xl">
          {market && <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-l-xl border border-r-0 border-border bg-background px-3 text-sm text-muted-foreground">{market.prefix}</span>}
          <Input id="profile-phone" name="phone" type="tel" autoComplete="tel" required maxLength={40}
            value={phone} onChange={(event) => setPhone(event.target.value)}
            placeholder="Enter your phone number"
            aria-invalid={Boolean(phoneError)} aria-describedby={phoneError ? "phone-error" : undefined}
            className={market ? "rounded-l-none rounded-r-xl sm:min-h-[60px]" : "rounded-xl sm:min-h-[60px]"} />
        </div>
        {phoneError && <p id="phone-error" className="text-sm text-destructive">{phoneError}</p>}
      </div>
      {editing && <p className="text-sm text-muted-foreground">Changing your country restarts identity verification.</p>}
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending} className="mt-auto min-h-11 w-full rounded-xl sm:min-h-12">
        {pending && <BrandLoader label="Saving profile…" inline />}{editing ? "Save profile" : "Continue"}
      </Button>
    </form>
  );
}
