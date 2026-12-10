import { confirmReview } from "@paysplit/contracts/destinations";
import { createSplitRule, editSplitRule, reviewSplitRule, revisionInput, splitRuleParams, splitRulePaths, splitRuleQuery } from "@paysplit/contracts/split-rules";
import express from "express";
import { clientIp } from "../auth/auth.controller.ts";
import { AuthError } from "../auth/auth.errors.ts";
import type { AuthService } from "../auth/auth.service.ts";
import {
  authenticatedConfiguration, configurationActor, configurationBody, configurationError, configurationInput, requireJson,
} from "../destinations/configuration-http.ts";
import type { SplitRuleReviews } from "./split-rule-reviews.service.ts";
import type { createSplitRulesService } from "./split-rules.service.ts";

export type SplitRulesService = ReturnType<typeof createSplitRulesService>;
const detail = splitRulePaths.detail.replace("{ruleId}", ":ruleId");

export function createSplitRulesRouter(service: SplitRulesService, auth?: AuthService, bffToken?: string, reviews?: SplitRuleReviews) {
  const router = express.Router();
  router.use(splitRulePaths.collection, authenticatedConfiguration(bffToken, auth));
  router.get(splitRulePaths.collection, async (req, res) => {
    res.json(await service.list(configurationActor(res), configurationInput(splitRuleQuery, req.query)));
  });
  router.post(splitRulePaths.collection, requireJson, configurationBody, async (req, res) => {
    const result = await service.create(configurationActor(res), configurationInput(createSplitRule, req.body));
    res.location(`${splitRulePaths.collection}/${result.id}`).status(201).json(result);
  });
  router.get(splitRulePaths.forecast, async (_req, res) => {
    res.json(await service.forecast(configurationActor(res)));
  });
  router.get(detail, async (req, res) => {
    res.json(await service.read(configurationActor(res), configurationInput(splitRuleParams, req.params).ruleId));
  });
  router.put(detail, requireJson, configurationBody, async (req, res) => {
    const { ruleId } = configurationInput(splitRuleParams, req.params);
    res.json(await service.edit(configurationActor(res), ruleId, configurationInput(editSplitRule, req.body)));
  });
  router.post(`${detail}/pause`, requireJson, configurationBody, async (req, res) => {
    const { ruleId } = configurationInput(splitRuleParams, req.params);
    const { revision } = configurationInput(revisionInput, req.body);
    res.json(await service.transition(configurationActor(res), ruleId, revision, "pause"));
  });
  router.post(`${detail}/archive`, requireJson, configurationBody, async (req, res) => {
    const { ruleId } = configurationInput(splitRuleParams, req.params);
    const { revision } = configurationInput(revisionInput, req.body);
    await service.transition(configurationActor(res), ruleId, revision, "archive");
    res.sendStatus(204);
  });
  router.post(`${detail}/review`, requireJson, configurationBody, async (req, res) => {
    if (!reviews) throw new AuthError("CONFIGURATION_UNAVAILABLE");
    const { ruleId } = configurationInput(splitRuleParams, req.params);
    res.json(await reviews.review(configurationActor(res), ruleId, configurationInput(reviewSplitRule, req.body)));
  });
  router.post(`${detail}/confirm`, requireJson, configurationBody, async (req, res) => {
    if (!reviews) throw new AuthError("CONFIGURATION_UNAVAILABLE");
    const { ruleId } = configurationInput(splitRuleParams, req.params);
    res.json(await reviews.confirm(configurationActor(res), ruleId, configurationInput(confirmReview, req.body), clientIp(req)));
  });
  router.use(splitRulePaths.collection, configurationError);
  return router;
}
