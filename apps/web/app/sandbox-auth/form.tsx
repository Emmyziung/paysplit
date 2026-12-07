"use client";

import { useActionState, useState } from "react";
import { runAuthProbe } from "./actions";

const actions = [
  { value: "signup", label: "Sign up" },
  { value: "confirm", label: "Confirm email" },
  { value: "signin", label: "Sign in" },
  { value: "request-reset", label: "Request password reset" },
  { value: "reset", label: "Reset password" },
  { value: "signout", label: "Sign out" },
  { value: "sentry", label: "Send test web error" },
];

export function AuthProbeForm() {
  const [action, setAction] = useState("signup");
  const [message, submit, pending] = useActionState(runAuthProbe, "");
  const needsPassword = ["signup", "signin", "reset"].includes(action);
  const needsCode = ["confirm", "reset"].includes(action);
  return (
    <form action={submit}>
      <p><label>Check <select name="action" value={action} onChange={(event) => setAction(event.target.value)}>
        {actions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select></label></p>
      {action !== "signout" && action !== "sentry" && (
        <>
          <p><label>Test access code <input type="password" name="accessCode" maxLength={100} required /></label></p>
          <p><label>Test email <input type="email" name="email" autoComplete="email" required /></label></p>
        </>
      )}
      {needsPassword && <p><label>Password <input type="password" name="password"
        autoComplete={action === "signin" ? "current-password" : "new-password"} required /></label></p>}
      {needsCode && <p><label>Email code <input name="code" inputMode="numeric"
        autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label></p>}
      <button type="submit" disabled={pending}>{pending ? "Checking…" : "Run check"}</button>
      <p role="status">{message}</p>
    </form>
  );
}
