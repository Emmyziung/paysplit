import "server-only";

import type { z } from "zod";
import type { AuthFormState } from "./form-state";

export function readAuthForm<Input>(schema: z.ZodType<Input>, form: FormData, fields: readonly string[]) {
  const input = Object.fromEntries(fields.map((field) => [field, form.get(field) ?? ""]));
  const result = schema.safeParse(input);
  if (result.success) return { ok: true as const, value: result.data };
  const errors: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && fields.includes(field)) {
      errors[field] ??= [];
      errors[field].push(issue.code === "invalid_type" ? "Enter a value for this field." : issue.message);
    }
  }
  const state: AuthFormState = { status: "error", message: "Check the highlighted fields.", fields: errors };
  return { ok: false as const, state };
}
