import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { emailInput, emailProof, sessionCredential } from "@paysplit/contracts";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { webOrigin } from "./web-origin";

const proofLifetimeSeconds = 15 * 60;
const verificationLifetimeSeconds = 24 * 60 * 60;
export type ProofKind = "email" | "recovery";
type EmailVerification = { pendingEmail: string } | { confirmedProof: string };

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

function verificationSignature(data: string) {
  const key = process.env.BFF_TOKEN;
  return key && createHmac("sha256", key).update(`paysplit:confirmation:v1:${data}`).digest("base64url");
}

export const confirmationFingerprint = (proof: string) => createHash("sha256").update(proof).digest("base64url");

export async function setEmailVerification(state: EmailVerification) {
  const expiration = Date.now() + verificationLifetimeSeconds * 1000;
  const data = Buffer.from("pendingEmail" in state ? `${expiration}\npending\n${state.pendingEmail}`
    : `${expiration}\nconfirmed\n${state.confirmedProof}`).toString("base64url");
  const signature = verificationSignature(data);
  if (signature) (await cookies()).set({ ...attributes("email-verification"), value: `${data}.${signature}`, maxAge: verificationLifetimeSeconds });
}

export async function readEmailVerification(): Promise<EmailVerification | undefined> {
  const value = (await cookies()).get(attributes("email-verification").name)?.value;
  if (!value || !/^[A-Za-z0-9_-]{1,480}\.[A-Za-z0-9_-]{43}$/.test(value)) return;
  const [data, signature] = value.split(".");
  const expected = verificationSignature(data);
  if (!expected || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return;
  const [expiration, phase, proofOrEmail] = Buffer.from(data, "base64url").toString().split("\n");
  if (!Number.isSafeInteger(Number(expiration)) || Number(expiration) <= Date.now()) return;
  if (phase === "pending") {
    const email = emailInput.safeParse({ email: proofOrEmail });
    if (email.success) return { pendingEmail: email.data.email };
  }
  if (phase === "confirmed" && /^[A-Za-z0-9_-]{43}$/.test(proofOrEmail)) return { confirmedProof: proofOrEmail };
}
