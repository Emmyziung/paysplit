ALTER TABLE "sandbox"."Customer" ADD COLUMN "optionalEmail" boolean NOT NULL DEFAULT true;

CREATE TABLE "sandbox"."CustomerNotification" (
  id uuid PRIMARY KEY,
  "customerId" uuid NOT NULL REFERENCES "sandbox"."Customer" (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  kind text NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
  "eventKey" text NOT NULL CHECK (length("eventKey") BETWEEN 1 AND 128),
  "resourceId" uuid,
  "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "readAt" timestamptz(3),
  "emailState" text NOT NULL DEFAULT 'pending' CHECK ("emailState" IN ('pending','accepted','suppressed','failed','uncertain')),
  "emailDueAt" timestamptz(3) DEFAULT CURRENT_TIMESTAMP,
  "firstAttemptAt" timestamptz(3),
  "emailAttempts" integer NOT NULL DEFAULT 0 CHECK ("emailAttempts" >= 0),
  "emailLeaseId" uuid,
  "emailLeaseUntil" timestamptz(3),
  "emailSentAt" timestamptz(3),
  CHECK (("emailLeaseId" IS NULL) = ("emailLeaseUntil" IS NULL)),
  CHECK (("emailState" = 'pending') = ("emailDueAt" IS NOT NULL)),
  UNIQUE ("customerId", kind, "eventKey")
);

CREATE INDEX "CustomerNotification_customerId_createdAt_id_idx" ON "sandbox"."CustomerNotification" ("customerId", "createdAt", id);
CREATE INDEX "CustomerNotification_customerId_readAt_idx" ON "sandbox"."CustomerNotification" ("customerId", "readAt");
CREATE INDEX "CustomerNotification_emailState_emailDueAt_id_idx" ON "sandbox"."CustomerNotification" ("emailState", "emailDueAt", id);

CREATE TABLE "sandbox"."CustomerNotificationScan" (
  id integer PRIMARY KEY CHECK (id = 1),
  "dueAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "afterCustomerId" uuid
);
INSERT INTO "sandbox"."CustomerNotificationScan" (id) VALUES (1);

DO $grants$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT SELECT, INSERT ON "sandbox"."CustomerNotification" TO paysplit_sandbox_runtime;
    GRANT UPDATE ("readAt","emailState","emailDueAt","firstAttemptAt","emailAttempts","emailLeaseId","emailLeaseUntil","emailSentAt")
      ON "sandbox"."CustomerNotification" TO paysplit_sandbox_runtime;
    GRANT SELECT, UPDATE ("dueAt","afterCustomerId") ON "sandbox"."CustomerNotificationScan" TO paysplit_sandbox_runtime;
  END IF;
END
$grants$;
