import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import { safeEqual } from "../../security.ts";

const event = z.object({
  event_id: z.uuid().optional(),
  webhook_type: z.enum(["status.updated", "data.updated"]),
  timestamp: z.number().int(),
  session_id: z.uuid(),
  session_kind: z.literal("user").optional(),
  environment: z.literal("sandbox"),
  vendor_data: z.uuid().nullish(),
  workflow_id: z.uuid().nullish(),
});

export function diditWebhook(
  body: unknown, signature: string | undefined, timestamp: string | undefined,
  secret: string | undefined, now = Math.floor(Date.now() / 1_000),
) {
  if (!Buffer.isBuffer(body) || !signature || !secret || !timestamp || !/^\d{10}$/.test(timestamp) ||
      Math.abs(now - Number(timestamp)) > 300 ||
      !safeEqual(createHmac("sha256", secret).update(body).digest("hex"), signature)) return { valid: false } as const;
  let json: unknown;
  try { json = JSON.parse(body.toString("utf8")); } catch { return { valid: false } as const; }
  const parsed = event.safeParse(json);
  if (!parsed.success) return { valid: true } as const;
  if (Math.abs(now - parsed.data.timestamp) > 300) return { valid: false } as const;
  return {
    valid: true,
    event: {
      id: parsed.data.event_id ?? createHash("sha256").update(body).digest("hex"),
      sessionId: parsed.data.session_id,
      attemptId: parsed.data.vendor_data ?? undefined,
      workflowId: parsed.data.workflow_id ?? undefined,
    },
  } as const;
}
