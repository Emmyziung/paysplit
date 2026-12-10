CREATE TABLE "sandbox"."AdminPayInReview" (
  id UUID PRIMARY KEY,
  "adminId" UUID NOT NULL REFERENCES "sandbox"."Admin"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  "sessionDigest" TEXT NOT NULL,
  "customerId" UUID NOT NULL,
  "providerAccountId" TEXT NOT NULL,
  "amountMinor" BIGINT NOT NULL CHECK ("amountMinor" > 0),
  "ruleStamp" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);

CREATE TABLE "sandbox"."AdminPayIn" (
  id UUID PRIMARY KEY,
  "reviewId" UUID NOT NULL UNIQUE REFERENCES "sandbox"."AdminPayInReview"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  "customerId" UUID NOT NULL REFERENCES "sandbox"."SalaryAccount"("customerId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "providerAccountId" TEXT NOT NULL,
  "amountMinor" BIGINT NOT NULL CHECK ("amountMinor" > 0),
  "initiatedAt" TIMESTAMPTZ(3) NOT NULL,
  "receiptId" UUID UNIQUE,
  "failedAt" TIMESTAMPTZ(3),
  "failureReason" TEXT,
  FOREIGN KEY ("receiptId", "customerId") REFERENCES "sandbox"."SalaryReceipt"(id, "customerId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CHECK ("receiptId" IS NULL OR "failedAt" IS NULL),
  CHECK (("failedAt" IS NULL) = ("failureReason" IS NULL))
);
CREATE UNIQUE INDEX "AdminPayIn_receiptId_customerId_key" ON "sandbox"."AdminPayIn" ("receiptId", "customerId");
CREATE UNIQUE INDEX "AdminPayIn_one_pending_account" ON "sandbox"."AdminPayIn" ("customerId")
WHERE "receiptId" IS NULL AND "failedAt" IS NULL;
CREATE INDEX "AdminPayIn_initiatedAt_id_idx" ON "sandbox"."AdminPayIn" ("initiatedAt", id);

DO $grant_runtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT SELECT, INSERT ON "sandbox"."AdminPayInReview" TO paysplit_sandbox_runtime;
    GRANT SELECT, INSERT ON "sandbox"."AdminPayIn" TO paysplit_sandbox_runtime;
    GRANT UPDATE ("receiptId", "failedAt", "failureReason") ON "sandbox"."AdminPayIn" TO paysplit_sandbox_runtime;
  END IF;
END
$grant_runtime$;
