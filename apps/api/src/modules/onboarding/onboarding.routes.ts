import { onboardingPaths, profileInput } from "@paysplit/contracts/onboarding";
import express, { type ErrorRequestHandler } from "express";
import { safeEqual } from "../../security.ts";
import { authCommand, clientIp, requireCredential } from "../auth/auth.controller.ts";
import { AuthError } from "../auth/auth.errors.ts";
import type { AuthService } from "../auth/auth.service.ts";
import type { AuthRateLimit } from "../auth/rate-limit.ts";
import type { OnboardingService } from "./onboarding.service.ts";

interface Options {
  bffToken?: string;
  auth?: AuthService;
  service?: OnboardingService;
  limit?: AuthRateLimit;
}

export function createOnboardingRouter({ bffToken, auth, service, limit }: Options) {
  const router = express.Router();
  router.use(onboardingPaths.overview, async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const authorization = req.get("Authorization");
    if (!bffToken || !authorization || !safeEqual(`Bearer ${bffToken}`, authorization)) {
      throw new AuthError("UNAUTHENTICATED");
    }
    const credential = requireCredential(req);
    if (!auth || !service) throw new AuthError("VERIFICATION_UNAVAILABLE");
    const session = await auth.readSession(credential);
    res.locals.customerId = session.customer.id;
    next();
  });
  if (service) {
    router.get(onboardingPaths.overview, async (_req, res) => {
      res.json(await service.overview(res.locals.customerId));
    });
    router.put(onboardingPaths.profile, (req, _res, next) => {
      if (!req.is("application/json")) throw new AuthError("UNSUPPORTED_MEDIA_TYPE");
      next();
    }, express.json({ limit: "4kb", inflate: false }), authCommand(profileInput, async (input, _req, res) => {
      res.json(await service.saveProfile(res.locals.customerId, input));
    }));
    router.post(onboardingPaths.start, async (req, res) => {
      await limit?.("verificationStart", clientIp(req), res.locals.customerId);
      res.json(await service.start(res.locals.customerId));
    });
    router.post(onboardingPaths.refresh, async (req, res) => {
      await limit?.("verificationRefresh", clientIp(req), res.locals.customerId);
      res.json(await service.refresh(res.locals.customerId));
    });
  }
  const onError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    const status = typeof error === "object" && error && "status" in error ? error.status : undefined;
    const problem = error instanceof AuthError ? error : new AuthError(
      status === 413 ? "PAYLOAD_TOO_LARGE" : status === 400 ? "INVALID_REQUEST" :
        status === 415 ? "UNSUPPORTED_MEDIA_TYPE" : "VERIFICATION_UNAVAILABLE",
    );
    if (problem.retryAfter) res.set("Retry-After", String(problem.retryAfter));
    res.status(problem.status).type("application/problem+json").json({
      type: `urn:paysplit:problem:${problem.code.toLowerCase().replaceAll("_", "-")}`,
      title: problem.message, status: problem.status, code: problem.code,
      requestId: String(res.get("X-Request-Id") ?? "unavailable"), errors: problem.fields,
    });
  };
  router.use(onboardingPaths.overview, onError);
  return router;
}
