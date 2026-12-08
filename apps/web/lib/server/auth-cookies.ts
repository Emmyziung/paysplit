import "server-only";

import { emailProof, sessionCredential } from "@paysplit/contracts";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { webOrigin } from "./web-origin";

const proofLifetimeSeconds = 15 * 60;
export type ProofKind = "email" | "recovery";

function attributes(name: string) {
  const secure = webOrigin().protocol === "https:";
  return {
    name: secure ? `__Host-paysplit-${name}` : `paysplit-${name}`,
    secure, path: "/", httpOnly: true, sameSite: "lax" as const,
  };
}

export async function readSessionCookie() {
  const parsed = sessionCredential.safeParse((await cookies()).get(attributes("session").name)?.value);
  return parsed.success ? parsed.data : undefined;
}

export async function setSessionCookie(credential: string, expiresAt: string) {
  (await cookies()).set({ ...attributes("session"), value: credential, expires: new Date(expiresAt) });
}

export async function clearSessionCookie() {
  (await cookies()).set({ ...attributes("session"), value: "", maxAge: 0 });
}

export function stageProof(response: NextResponse, kind: ProofKind, tokenHash: string) {
  response.cookies.set({ ...attributes(`proof-${kind}`), value: tokenHash, maxAge: proofLifetimeSeconds });
}

export async function readProof(kind: ProofKind) {
  const proof = emailProof.safeParse((await cookies()).get(attributes(`proof-${kind}`).name)?.value);
  return proof.success ? proof.data : undefined;
}

export async function clearProof(kind: ProofKind) {
  (await cookies()).set({ ...attributes(`proof-${kind}`), value: "", maxAge: 0 });
}
