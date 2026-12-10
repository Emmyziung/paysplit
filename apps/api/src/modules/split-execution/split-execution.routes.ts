import { listPage } from "@paysplit/contracts/destinations";
import {
  executionDashboard, executionDashboardQuery, executionHistory, executionParams, executionPaths, executionQuery, executionReceipts,
  runNowConfirmation, runNowInput,
} from "@paysplit/contracts/split-execution";
import express from "express";
import { clientIp } from "../auth/auth.controller.ts";
import type { AuthService } from "../auth/auth.service.ts";
import {
  authenticatedConfiguration, configurationActor, configurationBody, configurationError, configurationInput, requireJson,
} from "../destinations/configuration-http.ts";
import type { createSplitExecution } from "./split-execution.service.ts";

export function createSplitExecutionRouter(service: ReturnType<typeof createSplitExecution>, auth?: AuthService, bffToken?: string) {
  const router = express.Router();
  router.use(executionPaths.history, authenticatedConfiguration(bffToken, auth));
  router.get(executionPaths.receipts, async (req, res) => {
    const result = await service.receipts(configurationActor(res), configurationInput(listPage, req.query));
    res.json(executionReceipts.parse(result));
  });
  router.get(executionPaths.dashboard, async (req, res) => {
    const { fromMonth } = configurationInput(executionDashboardQuery, req.query);
    res.json(executionDashboard.parse(await service.dashboard(configurationActor(res), fromMonth)));
  });
  router.get(executionPaths.history, async (req, res) => {
    const result = await service.history(configurationActor(res), configurationInput(executionQuery, req.query));
    res.json(executionHistory.parse(result));
  });
  router.get(executionPaths.detail.replace("{executionId}", ":executionId"), async (req, res) => {
    const { executionId } = configurationInput(executionParams, req.params);
    res.json(await service.read(configurationActor(res), executionId));
  });
  router.post(executionPaths.review, requireJson, configurationBody, async (req, res) => {
    const { receiptId } = configurationInput(runNowInput, req.body);
    res.json(await service.review(configurationActor(res), receiptId));
  });
  router.post(executionPaths.confirm, requireJson, configurationBody, async (req, res) => {
    res.json(await service.confirm(configurationActor(res), configurationInput(runNowConfirmation, req.body), clientIp(req)));
  });
  router.use(executionPaths.history, configurationError);
  return router;
}
