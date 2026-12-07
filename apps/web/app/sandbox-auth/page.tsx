import { hasProbeSession } from "./actions";
import { AuthProbeForm } from "./form";

export const maxDuration = 90;

export default async function AuthProbePage() {
  return (
    <main>
      <h1>PaySplit account access check</h1>
      <p>Test session — {await hasProbeSession() ? "signed in" : "signed out"}</p>
      <AuthProbeForm />
    </main>
  );
}
