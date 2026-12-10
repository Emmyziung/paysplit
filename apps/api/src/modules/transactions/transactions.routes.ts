import { transactionPage, transactionParams, transactionPaths, transactionQuery } from "@paysplit/contracts/transactions";
import express from "express";
import type { AuthService } from "../auth/auth.service.ts";
import { authenticatedConfiguration, configurationActor, configurationError, configurationInput } from "../destinations/configuration-http.ts";
import type { createTransactions } from "./transactions.service.ts";

export function createTransactionsRouter(service: ReturnType<typeof createTransactions>, auth?: AuthService, bffToken?: string) {
  const router = express.Router();
  router.use(transactionPaths.collection, authenticatedConfiguration(bffToken, auth));
  router.get(transactionPaths.collection, async (req, res) => {
    res.json(transactionPage.parse(await service.list(configurationActor(res).customerId, configurationInput(transactionQuery, req.query))));
  });
  router.get(transactionPaths.detail.replace("{transactionId}", ":transactionId"), async (req, res) => {
    const { transactionId } = configurationInput(transactionParams, req.params);
    res.json(await service.read(configurationActor(res).customerId, transactionId));
  });
  router.use(transactionPaths.collection, configurationError);
  return router;
}
