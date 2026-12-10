import { salaryDepositParams, salaryDepositReview, salaryOverviewQuery, salaryPaths, salaryPreferences } from "@paysplit/contracts/salary-account";
import express from "express";
import { AuthError } from "../auth/auth.errors.ts";
import type { AuthService } from "../auth/auth.service.ts";
import {
  authenticatedConfiguration, configurationActor, configurationBody, configurationError, configurationInput, requireJson,
} from "../destinations/configuration-http.ts";
import type { salaryRepository } from "./salary.repository.ts";

export function createSalaryRouter(
  repository: ReturnType<typeof salaryRepository>, enabled: boolean, auth?: AuthService, bffToken?: string,
) {
  const router = express.Router();
  const overview = (customerId: string) => repository.overview(customerId, enabled);
  router.use(salaryPaths.overview, authenticatedConfiguration(bffToken, auth));
  router.get(salaryPaths.overview, async (req, res) => {
    const { after } = configurationInput(salaryOverviewQuery, req.query);
    res.json(await repository.overview(configurationActor(res).customerId, enabled, after));
  });
  router.get(salaryPaths.details, async (_req, res) => {
    res.json(await repository.details(configurationActor(res)));
  });
  router.put(salaryPaths.preferences, requireJson, configurationBody, async (req, res) => {
    const actor = configurationActor(res);
    await repository.preferences(actor, configurationInput(salaryPreferences, req.body));
    res.json(await overview(actor.customerId));
  });
  router.post(salaryPaths.retry, async (_req, res) => {
    if (!enabled) throw new AuthError("CONFIGURATION_UNAVAILABLE");
    const actor = configurationActor(res);
    await repository.retry(actor);
    res.json(await overview(actor.customerId));
  });
  router.post(salaryPaths.clearPayer, async (_req, res) => {
    const actor = configurationActor(res);
    await repository.clearPayer(actor);
    res.json(await overview(actor.customerId));
  });
  router.post(salaryPaths.review.replace("{receiptId}", ":receiptId"), requireJson, configurationBody, async (req, res) => {
    const actor = configurationActor(res);
    const { receiptId } = configurationInput(salaryDepositParams, req.params);
    await repository.review(actor, receiptId, configurationInput(salaryDepositReview, req.body));
    res.json(await overview(actor.customerId));
  });
  router.use(salaryPaths.overview, configurationError);
  return router;
}
