"use client";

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
};

export function AuthField({ field, errors }: { field: Field; errors?: string[] }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const password = field.type === "password";
  const invalid = Boolean(errors?.length);
  const description = [field.hint && `${id}-hint`, invalid && `${id}-error`].filter(Boolean).join(" ");

  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{field.label}</Label>
      <div className="relative">
        <Input id={id} name={field.name} type={password && visible ? "text" : field.type ?? "text"}
          autoComplete={field.autoComplete} placeholder={field.placeholder} required
          aria-invalid={invalid || undefined} aria-describedby={description || undefined}
          className={password ? "min-h-[60px] rounded-xl pr-12 shadow-xs" : "min-h-[60px] rounded-xl shadow-xs"} />
        {password && (
          <button type="button" aria-controls={id} aria-label={visible ? `Hide ${field.label.toLowerCase()}` : `Show ${field.label.toLowerCase()}`}
            onClick={() => setVisible((current) => !current)}
            className="absolute inset-y-0 right-1 my-auto grid size-11 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
            <Image src="/brand/show-password.svg" alt="" width={20} height={20} />
          </button>
        )}
      </div>
      {field.hint && <p id={`${id}-hint`} className="text-sm text-muted-foreground">{field.hint}</p>}
      {invalid && <p id={`${id}-error`} className="text-sm text-destructive">{errors?.join(" ")}</p>}
    </div>
  );
}
