BEGIN;

CREATE TABLE "sandbox"."Destination" (
  "id" UUID PRIMARY KEY,
  "customerId" UUID NOT NULL REFERENCES "sandbox"."Customer" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "kind" TEXT NOT NULL,
  "name" TEXT NOT NULL CHECK (length(btrim("name")) BETWEEN 1 AND 80),
  "category" TEXT NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'NGN' CHECK ("currency" = 'NGN'),
  "description" TEXT,
  "targetMinor" BIGINT CHECK ("targetMinor" > 0),
  "narration" TEXT,
  "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" > 0),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "archivedAt" TIMESTAMPTZ(3),
  UNIQUE ("customerId", "id"),
  CHECK (
    ("kind" = 'wallet' AND "category" IN ('Savings','Emergency','Rent','Bills','Education','Travel','Investment','Other')
      AND "narration" IS NULL) OR
    ("kind" = 'beneficiary' AND "category" IN ('Family','Personal','Rent','Utilities','Education','Bills','Other')
      AND "description" IS NULL AND "targetMinor" IS NULL)
  )
);

CREATE INDEX "Destination_customerId_archivedAt_createdAt_id_idx"
ON "sandbox"."Destination" ("customerId", "archivedAt", "createdAt", "id");

CREATE TABLE "sandbox"."RecipientRevision" (
  "customerId" UUID NOT NULL,
  "destinationId" UUID NOT NULL,
  "number" INTEGER NOT NULL CHECK ("number" > 0),
  "bankCode" TEXT NOT NULL CHECK ("bankCode" ~ '^[0-9]{3,12}$'),
  "bankName" TEXT NOT NULL,
  "encryptedAccount" TEXT NOT NULL,
  "maskedAccountNumber" TEXT NOT NULL CHECK ("maskedAccountNumber" ~ '^[*]{6}[0-9]{4}$'),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("customerId", "destinationId", "number"),
  FOREIGN KEY ("customerId", "destinationId") REFERENCES "sandbox"."Destination" ("customerId", "id")
    ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE "sandbox"."RecipientLookup" (
  "id" UUID PRIMARY KEY,
  "customerId" UUID NOT NULL REFERENCES "sandbox"."Customer" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "sessionDigest" TEXT NOT NULL,
  "bankCode" TEXT NOT NULL CHECK ("bankCode" ~ '^[0-9]{3,12}$'),
  "bankName" TEXT NOT NULL,
  "encryptedAccount" TEXT NOT NULL,
  "maskedAccountNumber" TEXT NOT NULL CHECK ("maskedAccountNumber" ~ '^[*]{6}[0-9]{4}$'),
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "consumedAt" TIMESTAMPTZ(3)
);
CREATE INDEX "RecipientLookup_expiresAt_idx" ON "sandbox"."RecipientLookup" ("expiresAt");

CREATE TABLE "sandbox"."SplitRule" (
  "id" UUID PRIMARY KEY,
  "customerId" UUID NOT NULL REFERENCES "sandbox"."Customer" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "destinationId" UUID NOT NULL,
  "name" TEXT NOT NULL CHECK (length(btrim("name")) BETWEEN 1 AND 80),
  "status" TEXT NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft','active','paused','archived')),
  "fixedMinor" BIGINT,
  "basisPoints" INTEGER,
  "priority" INTEGER NOT NULL CHECK ("priority" BETWEEN 1 AND 10),
  "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" > 0),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "archivedAt" TIMESTAMPTZ(3),
  UNIQUE ("customerId", "id"),
  FOREIGN KEY ("customerId", "destinationId") REFERENCES "sandbox"."Destination" ("customerId", "id")
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CHECK (("status" = 'archived') = ("archivedAt" IS NOT NULL)),
  CHECK (
    ("fixedMinor" IS NOT NULL AND "fixedMinor" > 0 AND "basisPoints" IS NULL) OR
    ("fixedMinor" IS NULL AND "basisPoints" IS NOT NULL AND "basisPoints" BETWEEN 1 AND 10000)
  )
);
CREATE UNIQUE INDEX "SplitRule_current_destination_key" ON "sandbox"."SplitRule" ("destinationId") WHERE "archivedAt" IS NULL;
CREATE INDEX "SplitRule_customerId_archivedAt_priority_createdAt_id_idx"
ON "sandbox"."SplitRule" ("customerId", "archivedAt", "priority", "createdAt", "id");

CREATE TABLE "sandbox"."SplitRuleRevision" (
  "customerId" UUID NOT NULL,
  "ruleId" UUID NOT NULL,
  "number" INTEGER NOT NULL CHECK ("number" > 0),
  "destinationId" UUID NOT NULL,
  "recipientNumber" INTEGER,
  "name" TEXT NOT NULL,
  "status" TEXT NOT NULL CHECK ("status" IN ('draft','active','paused','archived')),
  "fixedMinor" BIGINT,
  "basisPoints" INTEGER,
  "priority" INTEGER NOT NULL CHECK ("priority" BETWEEN 1 AND 10),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("customerId", "ruleId", "number"),
  FOREIGN KEY ("customerId", "ruleId") REFERENCES "sandbox"."SplitRule" ("customerId", "id")
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("customerId", "destinationId") REFERENCES "sandbox"."Destination" ("customerId", "id")
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("customerId", "destinationId", "recipientNumber")
    REFERENCES "sandbox"."RecipientRevision" ("customerId", "destinationId", "number")
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CHECK (
    ("fixedMinor" IS NOT NULL AND "fixedMinor" > 0 AND "basisPoints" IS NULL) OR
    ("fixedMinor" IS NULL AND "basisPoints" IS NOT NULL AND "basisPoints" BETWEEN 1 AND 10000)
  )
);

CREATE TABLE "sandbox"."ConfigurationReview" (
  "id" UUID PRIMARY KEY,
  "customerId" UUID NOT NULL REFERENCES "sandbox"."Customer" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "sessionDigest" TEXT NOT NULL,
  "subjectId" UUID NOT NULL,
  "operation" TEXT NOT NULL CHECK ("operation" IN ('activate','resume','amend','bank_change')),
  "proposal" JSONB NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "consumedAt" TIMESTAMPTZ(3),
  "result" JSONB,
  CHECK (("consumedAt" IS NULL) = ("result" IS NULL))
);
CREATE INDEX "ConfigurationReview_expiresAt_idx" ON "sandbox"."ConfigurationReview" ("expiresAt");

CREATE TABLE "sandbox"."ConfigurationAudit" (
  "id" UUID PRIMARY KEY,
  "customerId" UUID NOT NULL REFERENCES "sandbox"."Customer" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "subjectId" UUID NOT NULL,
  "action" TEXT NOT NULL,
  "revision" INTEGER NOT NULL CHECK ("revision" > 0),
  "requestId" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ConfigurationAudit_customerId_createdAt_idx"
ON "sandbox"."ConfigurationAudit" ("customerId", "createdAt");

DO $grant_runtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON "sandbox"."Destination", "sandbox"."SplitRule" TO paysplit_sandbox_runtime;
    GRANT SELECT, INSERT ON "sandbox"."RecipientRevision" TO paysplit_sandbox_runtime;
    GRANT SELECT, INSERT, UPDATE ("consumedAt") ON "sandbox"."RecipientLookup" TO paysplit_sandbox_runtime;
    GRANT SELECT, INSERT, UPDATE ("consumedAt", "result") ON "sandbox"."ConfigurationReview" TO paysplit_sandbox_runtime;
    GRANT INSERT ON "sandbox"."SplitRuleRevision", "sandbox"."ConfigurationAudit" TO paysplit_sandbox_runtime;
  END IF;
END
$grant_runtime$;

COMMIT;
