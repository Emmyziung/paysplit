import { passwordRequirements } from "@paysplit/contracts";
import type { Field } from "./auth-field";

export const emailField: Field = { name: "email", label: "Email", type: "email", autoComplete: "email", placeholder: "Enter your email" };
export const passwordField: Field = { name: "password", label: "Password", type: "password", autoComplete: "current-password", placeholder: "******" };
export const newPasswordFields: readonly Field[][] = [[{
  ...passwordField, autoComplete: "new-password", hint: passwordRequirements,
}], [{ name: "confirmPassword", label: "Confirm password", type: "password", autoComplete: "new-password" }]];
export const signupPasswordFields: readonly Field[][] = [[{
  ...passwordField, autoComplete: "new-password", passwordChecklist: true,
}], newPasswordFields[1]];
export const nameFields: readonly Field[] = [
  { name: "firstName", label: "First Name", autoComplete: "given-name", placeholder: "Enter first name" },
  { name: "lastName", label: "Last Name", autoComplete: "family-name", placeholder: "Enter last name" },
];
