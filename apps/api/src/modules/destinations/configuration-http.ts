import express, { type ErrorRequestHandler, type RequestHandler, type Response } from "express";
import type { z } from "zod";
import { safeEqual } from "../../security.ts";
import { RecipientProviderUnavailable } from "../../infrastructure/payments/paystack-recipients.ts";
import { requireCredential } from "../auth/auth.controller.ts";
import { AuthError } from "../auth/auth.errors.ts";
import type { AuthService } from "../auth/auth.service.ts";
import { sessionDigest } from "../auth/session.service.ts";
import type { ConfigurationActor } from "./destinations.repository.ts";

export function configurationActor(res: Response): ConfigurationActor {
  return res.locals.configurationActor;
}

export function authenticatedConfiguration(bffToken?: string, auth?: AuthService): RequestHandler {
  return async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const authorization = req.get("Authorization");
    if (!bffToken || !authorization || !safeEqual(`Bearer ${bffToken}`, authorization)) throw new AuthError("UNAUTHENTICATED");
    const credential = requireCredential(req);
    if (!auth) throw new AuthError("CONFIGURATION_UNAVAILABLE");
    const session = await auth.readSession(credential);
    res.locals.configurationActor = {
      customerId: session.customer.id, sessionDigest: sessionDigest(credential),
      requestId: String(res.get("X-Request-Id") ?? "unavailable"),
    } satisfies ConfigurationActor;
    next();
  };
}

export const requireJson: RequestHandler = (req, _res, next) => {
  if (!req.is("application/json")) throw new AuthError("UNSUPPORTED_MEDIA_TYPE");
  next();
};
export const configurationBody = express.json({ limit: "8kb", inflate: false });

export function configurationInput<T>(schema: z.ZodType<T>, value: unknown) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const fields: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (typeof field === "string") {
        fields[field] ??= [];
        fields[field].push("Check this field.");
      }
    }
    throw new AuthError("VALIDATION_FAILED", { fields });
  }
  return parsed.data;
}

export const configurationError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  const status = typeof error === "object" && error && "status" in error ? error.status : undefined;
  const upstream = error instanceof RecipientProviderUnavailable ? error : undefined;
  const problem = error instanceof AuthError ? error : new AuthError(
    status === 413 ? "PAYLOAD_TOO_LARGE" : status === 400 ? "INVALID_REQUEST" :
      status === 415 ? "UNSUPPORTED_MEDIA_TYPE" : upstream?.retryAfter ? "RATE_LIMITED" : "CONFIGURATION_UNAVAILABLE",
    { retryAfter: upstream?.retryAfter },
  );
  const detail = upstream?.detail;
  if (problem.retryAfter) res.set("Retry-After", String(problem.retryAfter));
  res.status(problem.status).type("application/problem+json").json({
    type: `urn:paysplit:problem:${problem.code.toLowerCase().replaceAll("_", "-")}`,
    title: problem.message, status: problem.status, code: problem.code, detail, errors: problem.fields,
    requestId: String(res.get("X-Request-Id") ?? "unavailable"), resourceId: problem.resourceId,
  });
};
