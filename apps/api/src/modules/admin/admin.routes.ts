import { emailInput, sessionCredential, signInInput } from "@paysplit/contracts";
import { adminCustomerQuery, adminIdParams, adminMfaInput, adminPageQuery, adminPasswordInput, adminPaths, adminPayInConfirmation,
  adminPayInInput, adminProfileInput, adminRecoveryInput, adminSessionHeader, adminTransactionQuery } from "@paysplit/contracts/admin";
import express, { type Request, type Response } from "express";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { safeEqual } from "../../security.ts";
import { authCommand, clientIp } from "../auth/auth.controller.ts";
import { AuthError } from "../auth/auth.errors.ts";
import { configurationBody, configurationError, configurationInput, requireJson } from "../destinations/configuration-http.ts";
import { type AdminAuth, recordAdminAudit } from "./admin-auth.service.ts";
import type { AdminService } from "./admin.service.ts";

export const adminRequestId = (res: Response) => String(res.get("X-Request-Id") ?? "unavailable");
export function adminCredential(req: Request) {
  const credential = sessionCredential.safeParse(req.get(adminSessionHeader));
  if (!credential.success) throw new AuthError("UNAUTHENTICATED");
  return credential.data;
}

export function createAdminRouter(db: PrismaClient, auth: AdminAuth, token: string, service?: AdminService) {
  const router = express.Router();
  router.use("/v1/admin", (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const authorization = req.get("Authorization");
    if (!authorization || !safeEqual(`Bearer ${token}`, authorization)) throw new AuthError("UNAUTHENTICATED");
    res.locals.adminBff = true;
    next();
  });

  router.post(adminPaths.signIn, requireJson, configurationBody, authCommand(signInInput, async (input, req, res) => {
    res.json(await auth.begin(input.email, input.password, clientIp(req), adminRequestId(res)));
  }));
  router.post(adminPaths.verifyMfa, requireJson, configurationBody, authCommand(adminMfaInput, async (input, req, res) => {
    res.json(await auth.finish(input.challenge, input.code, clientIp(req), adminRequestId(res)));
  }));
  router.post(adminPaths.requestRecovery, requireJson, configurationBody, authCommand(emailInput, async (input, req, res) => {
    await auth.requestRecovery(input.email, clientIp(req));
    res.json({ accepted: true });
  }));
  router.post(adminPaths.completeRecovery, requireJson, configurationBody, authCommand(adminRecoveryInput, async (input, req, res) => {
    await auth.recover(input, clientIp(req), adminRequestId(res));
    res.sendStatus(204);
  }));
  router.get(adminPaths.session, async (req, res) => {
    res.json(await auth.session(adminCredential(req)));
  });
  router.delete(adminPaths.session, async (req, res) => {
    await auth.signOut(adminCredential(req), adminRequestId(res));
    res.sendStatus(204);
  });
  router.put(adminPaths.profile, requireJson, configurationBody, authCommand(adminProfileInput, async (input, req, res) => {
    res.json(await auth.updateProfile(adminCredential(req), input, adminRequestId(res)));
  }));
  router.post(adminPaths.password, requireJson, configurationBody, authCommand(adminPasswordInput, async (input, req, res) => {
    await auth.changePassword(adminCredential(req), input, clientIp(req), adminRequestId(res));
    res.sendStatus(204);
  }));

  if (service) {
    router.use("/v1/admin", async (req, res, next) => {
      const { admin } = await auth.session(adminCredential(req));
      res.locals.adminId = admin.id;
      next();
    });
    router.get(adminPaths.overview, async (req, res) => {
      res.json(await service.overview(adminCredential(req), adminRequestId(res)));
    });
    router.get(adminPaths.customers, async (req, res) => {
      res.json(await service.customers(adminCredential(req), adminRequestId(res), configurationInput(adminCustomerQuery, req.query)));
    });
    const expressPath = (path: string) => path.replace("{id}", ":id");
    router.get(expressPath(adminPaths.customer), async (req, res) => {
      res.json(await service.customer(adminCredential(req), adminRequestId(res), configurationInput(adminIdParams, req.params).id));
    });
    router.get(adminPaths.transactions, async (req, res) => {
      res.json(await service.transactions(adminCredential(req), adminRequestId(res), configurationInput(adminTransactionQuery, req.query)));
    });
    router.get(expressPath(adminPaths.transaction), async (req, res) => {
      res.json(await service.transaction(adminCredential(req), adminRequestId(res), configurationInput(adminIdParams, req.params).id));
    });
    router.get(adminPaths.runs, async (req, res) => {
      res.json(await service.runs(adminCredential(req), adminRequestId(res), configurationInput(adminPageQuery, req.query)));
    });
    router.get(expressPath(adminPaths.run), async (req, res) => {
      res.json(await service.run(adminCredential(req), adminRequestId(res), configurationInput(adminIdParams, req.params).id));
    });
    router.post(adminPaths.review, requireJson, configurationBody, authCommand(adminPayInInput, async (input, req, res) => {
      res.status(201).json(await service.review(adminCredential(req), input, adminRequestId(res)));
    }));
    router.post(adminPaths.confirm, requireJson, configurationBody, authCommand(adminPayInConfirmation, async (input, req, res) => {
      res.json(await service.confirm(adminCredential(req), input, clientIp(req), adminRequestId(res)));
    }));
  }

  router.use("/v1/admin", async (error: unknown, req: Request, res: Response, _next: express.NextFunction) => {
    if (res.locals.adminBff && error instanceof AuthError && [401, 403, 409, 422, 429].includes(error.status)) {
      await recordAdminAudit(db, { adminId: res.locals.adminId, requestId: adminRequestId(res), action: "admin_operation", outcome: error.code })
        .catch(() => undefined);
    }
    configurationError(error, req, res, _next);
  });
  return router;
}
