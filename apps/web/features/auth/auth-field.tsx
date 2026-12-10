"use client";

import { newPasswordChecks } from "@paysplit/contracts";
import Image from "next/image";
import { useId, useState, type ComponentProps } from "react";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";

export type Field = {
  name: string;
  label: string;
  type?: "email" | "text" | "password";
  autoComplete?: ComponentProps<"input">["autoComplete"];
  placeholder?: string;
  hint?: string;
  passwordChecklist?: boolean;
};

export function AuthField({ field, errors, attempted }: { field: Field; errors?: string[]; attempted: boolean }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const password = field.type === "password";
  const invalid = Boolean(errors?.length);
  const showFailures = touched || attempted;
  const invalidChecklist = field.passwordChecklist && showFailures && newPasswordChecks.some(({ meets }) => !meets(value));
  const description = [(field.hint || field.passwordChecklist) && `${id}-hint`, invalid && `${id}-error`].filter(Boolean).join(" ");

  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{field.label}</Label>
      <div className="relative isolate">
        <Input id={id} name={field.name} type={password && visible ? "text" : field.type ?? "text"}
          autoComplete={field.autoComplete} placeholder={field.placeholder} required
          aria-invalid={invalid || invalidChecklist || undefined} aria-describedby={description || undefined}
          {...(field.passwordChecklist ? {
            value, onChange: (event: React.ChangeEvent<HTMLInputElement>) => setValue(event.currentTarget.value),
            onBlur: () => setTouched(true),
          } : {})}
          className={password ? "min-h-[60px] rounded-xl pr-12" : "min-h-[60px] rounded-xl"} />
        {password && (
          <button type="button" aria-controls={id} aria-label={visible ? `Hide ${field.label.toLowerCase()}` : `Show ${field.label.toLowerCase()}`}
            onClick={() => setVisible((current) => !current)} aria-pressed={visible}
            className="absolute top-1/2 right-1 z-10 grid size-11 -translate-y-1/2 touch-manipulation place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
            <Image className="pointer-events-none" src={visible ? "/brand/show-password.svg" : "/brand/eye-off.svg"} alt="" width={24} height={24} />
          </button>
        )}
      </div>
      {field.hint && <p id={`${id}-hint`} className="text-sm text-muted-foreground">{field.hint}</p>}
      {field.passwordChecklist && <ul id={`${id}-hint`} aria-label="Password requirements" className="space-y-0.5 text-xs">
        {newPasswordChecks.map(({ label, meets }) => {
          const met = meets(value);
          const unmet = !met && showFailures;
          return <li key={label} data-status={met ? "met" : unmet ? "unmet" : "pending"}
            className={met ? "text-[#166534]" : unmet ? "text-destructive" : "text-muted-foreground"}>
            <span aria-hidden="true" className="mr-1.5 inline-block w-3">{met ? "✓" : unmet ? "×" : "·"}</span>{label}
            <span className="sr-only">{met ? " (met)" : unmet ? " (not met)" : ""}</span>
          </li>;
        })}
      </ul>}
      {invalid && <p id={`${id}-error`} className="text-sm text-destructive">{errors?.join(" ")}</p>}
    </div>
  );
}
