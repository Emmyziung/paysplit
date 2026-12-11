import {
  notification, notificationPage, notificationParams, notificationPaths, notificationPreferences, notificationQuery, notificationSummary,
} from "@paysplit/contracts/notifications";
import express from "express";
import type { AuthService } from "../auth/auth.service.ts";
import { authenticatedConfiguration, configurationActor, configurationBody, configurationError, configurationInput, requireJson } from "../destinations/configuration-http.ts";
import type { createNotifications } from "./notifications.service.ts";

export function createNotificationsRouter(service: ReturnType<typeof createNotifications>, auth?: AuthService, bffToken?: string) {
  const router = express.Router();
  router.use(notificationPaths.collection, authenticatedConfiguration(bffToken, auth));
  router.get(notificationPaths.collection, async (req, res) => {
    const query = configurationInput(notificationQuery, req.query);
    res.json(notificationPage.parse(await service.list(configurationActor(res).customerId, query)));
  });
  router.get(notificationPaths.summary, async (_req, res) => {
    res.json(notificationSummary.parse(await service.summary(configurationActor(res).customerId)));
  });
  router.get(notificationPaths.preferences, async (_req, res) => {
    res.json(notificationPreferences.parse(await service.preferences(configurationActor(res).customerId)));
  });
  router.put(notificationPaths.preferences, requireJson, configurationBody, async (req, res) => {
    const { optionalEmail } = configurationInput(notificationPreferences, req.body);
    res.json(notificationPreferences.parse(await service.updatePreferences(configurationActor(res), optionalEmail)));
  });
  router.post(notificationPaths.read.replace("{notificationId}", ":notificationId"), async (req, res) => {
    const { notificationId } = configurationInput(notificationParams, req.params);
    res.json(notification.parse(await service.read(configurationActor(res), notificationId)));
  });
  router.use(notificationPaths.collection, configurationError);
  return router;
}
