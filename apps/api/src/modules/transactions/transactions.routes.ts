import { personalDataInput, statementQuery, transactionPage, transactionParams, transactionPaths, transactionQuery } from "@paysplit/contracts/transactions";
import express from "express";
import { clientIp } from "../auth/auth.controller.ts";
import { AuthError } from "../auth/auth.errors.ts";
import type { AuthService } from "../auth/auth.service.ts";
import { authenticatedConfiguration, configurationActor, configurationBody, configurationError, configurationInput, requireJson } from "../destinations/configuration-http.ts";
import { receiptPdf, statementCsv, statementPdf } from "./transaction-documents.ts";
import type { createTransactions } from "./transactions.service.ts";

export function createTransactionsRouter(service: ReturnType<typeof createTransactions>, auth?: AuthService, bffToken?: string) {
  const router = express.Router();
  const protectedPaths = [transactionPaths.collection, transactionPaths.personalData];
  router.use(protectedPaths, authenticatedConfiguration(bffToken, auth));
  router.get(transactionPaths.collection, async (req, res) => {
    res.json(transactionPage.parse(await service.list(configurationActor(res).customerId, configurationInput(transactionQuery, req.query))));
  });
  router.get(transactionPaths.statement, async (req, res) => {
    const actor = configurationActor(res);
    const query = configurationInput(statementQuery, req.query);
    const { payload, from, to } = await service.exportFile(actor, clientIp(req), "statement", actor.customerId, async () => {
      const statement = await service.statement(actor.customerId, query);
      return { payload: query.format === "csv" ? statementCsv(statement) : await statementPdf(statement), from: statement.from, to: statement.to };
    });
    res.attachment(`paysplit-statement-${from}-${to}.${query.format}`).send(payload);
  });
  router.get(transactionPaths.receipt.replace("{transactionId}", ":transactionId"), async (req, res) => {
    const actor = configurationActor(res);
    const { transactionId } = configurationInput(transactionParams, req.params);
    const subjectId = transactionId.split(":")[1];
    const payload = await service.exportFile(actor, clientIp(req), "receipt", subjectId, async () =>
      receiptPdf(await service.receipt(actor.customerId, transactionId)));
    res.attachment(`paysplit-receipt-${subjectId}.pdf`).send(payload);
  });
  router.get(transactionPaths.detail.replace("{transactionId}", ":transactionId"), async (req, res) => {
    const { transactionId } = configurationInput(transactionParams, req.params);
    res.json(await service.read(configurationActor(res).customerId, transactionId));
  });
  router.post(transactionPaths.personalData, requireJson, configurationBody, async (req, res) => {
    const actor = configurationActor(res);
    const { currentPassword } = configurationInput(personalDataInput, req.body);
    if (!auth) throw new AuthError("CONFIGURATION_UNAVAILABLE");
    const ip = clientIp(req);
    const data = await service.exportFile(actor, ip, "personal_data", actor.customerId, async () => {
      const version = await auth.verifyCurrentPassword(actor.customerId, currentPassword, ip);
      return service.personalData(actor, version);
    });
    res.attachment("paysplit-personal-data.json").json(data);
  });
  router.use(protectedPaths, configurationError);
  return router;
}
