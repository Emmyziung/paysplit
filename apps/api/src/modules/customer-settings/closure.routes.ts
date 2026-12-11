import { customerClosureInput, customerClosurePath, customerClosureView } from "@paysplit/contracts/customer-settings";
import express from "express";
import { clientIp } from "../auth/auth.controller.ts";
import type { AuthService } from "../auth/auth.service.ts";
import { authenticatedConfiguration, configurationActor, configurationBody, configurationError, configurationInput, requireJson } from "../destinations/configuration-http.ts";
import type { createCustomerClosure } from "./closure.service.ts";

export function createCustomerClosureRouter(service: ReturnType<typeof createCustomerClosure>, auth?: AuthService, bffToken?: string) {
  const router = express.Router();
  router.use(customerClosurePath, authenticatedConfiguration(bffToken, auth));
  router.get(customerClosurePath, async (_req, res) => {
    res.json(customerClosureView.parse(await service.status(configurationActor(res))));
  });
  router.post(customerClosurePath, requireJson, configurationBody, async (req, res) => {
    const { currentPassword } = configurationInput(customerClosureInput, req.body);
    res.json(customerClosureView.parse(await service.close(configurationActor(res), currentPassword, clientIp(req))));
  });
  router.use(customerClosurePath, configurationError);
  return router;
}
