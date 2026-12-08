import { describe, expect, it } from "vitest";
import { registerInput, resetPasswordInput, signInInput } from "./auth.ts";

describe("customer password policy", () => {
  const registration = { firstName: "Sandbox", lastName: "Customer", email: " Demo@Example.org " };

  it("accepts eight characters and normalizes the email only", () => {
    expect(registerInput.parse({ ...registration, password: "A abcd1!", confirmPassword: "A abcd1!" }))
      .toMatchObject({ email: "demo@example.org", password: "A abcd1!" });
  });

  it.each(["Abcd1!x", "abcdef1!", "ABCDEF1!", "Abcdefg!", "Abcdef12", "Abcd123 ", `Aa1!${"é".repeat(35)}`])(
    "rejects new passwords that violate length or composition",
    (password) => expect(resetPasswordInput.safeParse({ password, confirmPassword: password }).success).toBe(false),
  );

  it("requires matching passwords and rejects undeclared fields", () => {
    expect(registerInput.safeParse({ ...registration, password: "Abcdef1!", confirmPassword: "Abcdef2!" }).success).toBe(false);
    expect(registerInput.safeParse({ ...registration, password: "Abcdef1!", confirmPassword: "Abcdef1!", role: "admin" }).success).toBe(false);
  });

  it("allows Supabase to verify an existing password under the prior policy", () => {
    expect(signInInput.safeParse({ email: "demo@example.org", password: "existing" }).success).toBe(true);
  });
});
