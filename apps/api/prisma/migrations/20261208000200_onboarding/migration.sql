ALTER TABLE "sandbox"."Customer"
  ADD COLUMN "country" VARCHAR(2),
  ADD COLUMN "phone" VARCHAR(16),
  ADD CONSTRAINT "Customer_profile_check" CHECK (
    ("country" IS NULL AND "phone" IS NULL) OR
    ("country" IS NOT NULL AND "phone" IS NOT NULL AND
     "country" IN ('NG', 'AR', 'US') AND "phone" ~ '^[+][1-9][0-9]{1,14}$')
  );

CREATE TABLE "sandbox"."VerificationAttempt" (
  "id" UUID PRIMARY KEY,
  "customerId" UUID NOT NULL REFERENCES "sandbox"."Customer" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "country" VARCHAR(2) NOT NULL CHECK ("country" IN ('NG', 'AR', 'US')),
  "workflowId" UUID NOT NULL,
  "providerSessionId" UUID UNIQUE,
  "status" TEXT NOT NULL DEFAULT 'in_progress' CHECK ("status" IN
    ('in_progress', 'pending_review', 'action_required', 'approved', 'rejected', 'reverification_required')),
  "method" TEXT CHECK ("method" IN ('nigerian_lookup', 'bvn', 'nin', 'document')),
  "captureExpiresAt" TIMESTAMPTZ(3),
  "reviewedAt" TIMESTAMPTZ(3),
  "approvedAt" TIMESTAMPTZ(3),
  "supersededAt" TIMESTAMPTZ(3),
  "claimUntil" TIMESTAMPTZ(3),
  "refreshAt" TIMESTAMPTZ(3),
  "refreshFailures" INTEGER NOT NULL DEFAULT 0,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "VerificationAttempt_current_customer_key"
  ON "sandbox"."VerificationAttempt" ("customerId") WHERE "supersededAt" IS NULL;
CREATE INDEX "VerificationAttempt_customerId_createdAt_idx"
  ON "sandbox"."VerificationAttempt" ("customerId", "createdAt");
CREATE INDEX "VerificationAttempt_refreshAt_idx" ON "sandbox"."VerificationAttempt" ("refreshAt");

CREATE TABLE "sandbox"."VerificationAudit" (
  "id" BIGSERIAL PRIMARY KEY,
  "attemptId" UUID NOT NULL REFERENCES "sandbox"."VerificationAttempt" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "action" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "VerificationAudit_attemptId_createdAt_idx"
  ON "sandbox"."VerificationAudit" ("attemptId", "createdAt");

DO $grant_runtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON "sandbox"."VerificationAttempt" TO paysplit_sandbox_runtime;
    GRANT INSERT ON "sandbox"."VerificationAudit" TO paysplit_sandbox_runtime;
    GRANT USAGE ON SEQUENCE "sandbox"."VerificationAudit_id_seq" TO paysplit_sandbox_runtime;
  END IF;
END
$grant_runtime$;
