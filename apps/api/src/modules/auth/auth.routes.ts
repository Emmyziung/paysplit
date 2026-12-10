import {
  authPaths, changePasswordInput, confirmInput, emailInput, recoveryInput, registerInput, signInInput,
} from "@paysplit/contracts";
import express, { type ErrorRequestHandler } from "express";
import { safeEqual } from "../../security.ts";
import { authCommand, clientIp, readCredential, requireCredential } from "./auth.controller.ts";
import { AuthError } from "./auth.errors.ts";
import type { AuthService } from "./auth.service.ts";

type Options = { bffToken?: string; auth?: AuthService; reportError?: (requestId: string) => void };

function asProblem(error: unknown) {
  if (error instanceof AuthError) return error;
  if (typeof error === "object" && error && "status" in error) {
    if (error.status === 400) return new AuthError("INVALID_REQUEST");
    if (error.status === 413) return new AuthError("PAYLOAD_TOO_LARGE");
    if (error.status === 415) return new AuthError("UNSUPPORTED_MEDIA_TYPE");
  }
  return new AuthError("AUTH_UNAVAILABLE");
}

export function createAuthRouter({ bffToken, auth, reportError }: Options) {
  const router = express.Router();
  router.use("/v1/auth", (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const authorization = req.get("Authorization");
    if (!bffToken || !authorization || !safeEqual(`Bearer ${bffToken}`, authorization)) {
      throw new AuthError("UNAUTHENTICATED");
    }
    if (!auth) throw new AuthError("AUTH_UNAVAILABLE");
    if (req.method === "POST" && !req.is("application/json")) throw new AuthError("UNSUPPORTED_MEDIA_TYPE");
    next();
  });

  if (auth) {
    const json = express.json({ limit: "8kb", inflate: false });
    router.post(authPaths.register, json, authCommand(registerInput, async (input, req, res) => {
      await auth.register(input, clientIp(req));
      res.json({ accepted: true });
    }));
    router.post(authPaths.resend, json, authCommand(emailInput, async (input, req, res) => {
      await auth.resend(input.email, clientIp(req));
      res.json({ accepted: true });
    }));
    router.post(authPaths.confirm, json, authCommand(confirmInput, async (input, req, res) => {
      await auth.confirm(input.tokenHash, clientIp(req));
      res.sendStatus(204);
    }));
    router.post(authPaths.signIn, json, authCommand(signInInput, async (input, req, res) => {
      res.json(await auth.signIn(input, clientIp(req), readCredential(req)));
    }));
    router.post(authPaths.recoveryRequest, json, authCommand(emailInput, async (input, req, res) => {
      await auth.requestRecovery(input.email, clientIp(req));
      res.json({ accepted: true });
    }));
    router.post(authPaths.recoveryComplete, json, authCommand(recoveryInput, async (input, req, res) => {
      await auth.completeRecovery(input, clientIp(req));
      res.sendStatus(204);
    }));
    router.post(authPaths.changePassword, json, authCommand(changePasswordInput, async (input, req, res) => {
      res.json(await auth.changePassword(requireCredential(req), input, clientIp(req)));
    }));
    router.get(authPaths.session, async (req, res) => {
      res.json(await auth.readSession(requireCredential(req)));
    });
    router.delete(authPaths.session, async (req, res) => {
      await auth.signOut(requireCredential(req));
      res.sendStatus(204);
    });
  }

  const onError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    const problem = asProblem(error);
    const requestId = String(res.get("X-Request-Id") || "unavailable");
    if (problem.status === 503) reportError?.(requestId);
    if (problem.retryAfter) res.set("Retry-After", String(problem.retryAfter));
    res.status(problem.status).type("application/problem+json").json({
      type: `urn:paysplit:problem:${problem.code.toLowerCase().replaceAll("_", "-")}`,
      title: problem.message, status: problem.status, code: problem.code, requestId, errors: problem.fields,
    });
  };
  router.use("/v1/auth", onError);
  return router;
}
