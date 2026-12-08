import {
  archiveDestination, confirmReview, createDestination, destinationParams, destinationPaths, destinationQuery, editDestination,
  lookupAccount, reviewBankChange,
} from "@paysplit/contracts/destinations";
import express from "express";
import { clientIp } from "../auth/auth.controller.ts";
import { AuthError } from "../auth/auth.errors.ts";
import type { AuthService } from "../auth/auth.service.ts";
import {
  authenticatedConfiguration, configurationActor, configurationBody, configurationError, configurationInput, requireJson,
} from "./configuration-http.ts";
import type { BankChangesService } from "./bank-changes.service.ts";
import type { DestinationsService } from "./destinations.service.ts";

const detail = destinationPaths.detail.replace("{destinationId}", ":destinationId");
const archive = destinationPaths.archive.replace("{destinationId}", ":destinationId");
const bankReview = destinationPaths.bankReview.replace("{destinationId}", ":destinationId");
const bankConfirm = destinationPaths.bankConfirm.replace("{destinationId}", ":destinationId");

export function createDestinationsRouter(service: DestinationsService, auth?: AuthService, bffToken?: string, bankChanges?: BankChangesService) {
  const router = express.Router();
  router.use(destinationPaths.collection, authenticatedConfiguration(bffToken, auth));

  router.get(destinationPaths.collection, async (req, res) => {
    res.json(await service.list(configurationActor(res), configurationInput(destinationQuery, req.query)));
  });
  router.post(destinationPaths.collection, requireJson, configurationBody, async (req, res) => {
    const result = await service.create(configurationActor(res), configurationInput(createDestination, req.body));
    res.location(`${destinationPaths.collection}/${result.id}`).status(201).json(result);
  });
  router.get(destinationPaths.banks, async (_req, res) => {
    res.json(await service.banks());
  });
  router.post(destinationPaths.lookup, requireJson, configurationBody, async (req, res) => {
    res.json(await service.lookup(configurationActor(res), configurationInput(lookupAccount, req.body), clientIp(req)));
  });
  router.post(bankReview, requireJson, configurationBody, async (req, res) => {
    if (!bankChanges) throw new AuthError("CONFIGURATION_UNAVAILABLE");
    const { destinationId } = configurationInput(destinationParams, req.params);
    res.json(await bankChanges.review(configurationActor(res), destinationId, configurationInput(reviewBankChange, req.body)));
  });
  router.post(bankConfirm, requireJson, configurationBody, async (req, res) => {
    if (!bankChanges) throw new AuthError("CONFIGURATION_UNAVAILABLE");
    const { destinationId } = configurationInput(destinationParams, req.params);
    res.json(await bankChanges.confirm(configurationActor(res), destinationId, configurationInput(confirmReview, req.body), clientIp(req)));
  });
  router.get(detail, async (req, res) => {
    const { destinationId } = configurationInput(destinationParams, req.params);
    res.json(await service.read(configurationActor(res), destinationId));
  });
  router.put(detail, requireJson, configurationBody, async (req, res) => {
    const { destinationId } = configurationInput(destinationParams, req.params);
    res.json(await service.edit(configurationActor(res), destinationId, configurationInput(editDestination, req.body)));
  });
  router.post(archive, requireJson, configurationBody, async (req, res) => {
    const { destinationId } = configurationInput(destinationParams, req.params);
    await service.archive(configurationActor(res), destinationId, configurationInput(archiveDestination, req.body));
    res.sendStatus(204);
  });
  router.use(destinationPaths.collection, configurationError);
  return router;
}
