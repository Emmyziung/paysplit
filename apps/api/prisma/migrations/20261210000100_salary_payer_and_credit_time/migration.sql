BEGIN;

ALTER TABLE "sandbox"."SalaryPreference"
    ADD COLUMN "payerId" VARCHAR(64),
    ADD COLUMN "payerBankName" VARCHAR(160),
    ADD CONSTRAINT "salary_preference_payer" CHECK (
        ("payerId" IS NULL AND "payerBankName" IS NULL)
        OR ("payerId" ~ '^[a-f0-9]{64}$' AND "payerBankName" IS NOT NULL)
    );

CREATE TABLE "sandbox"."SalaryPaydayChange" (
    "customerId" UUID NOT NULL REFERENCES "sandbox"."Customer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    "effectiveAt" TIMESTAMPTZ(3) NOT NULL,
    "day" INTEGER CHECK ("day" BETWEEN 1 AND 31),
    PRIMARY KEY ("customerId", "effectiveAt")
);

-- The current setting can be evidenced from its last recorded save.
INSERT INTO "sandbox"."SalaryPaydayChange" ("customerId", "effectiveAt", "day")
SELECT "customerId", "updatedAt", "expectedDay" FROM "sandbox"."SalaryPreference"
WHERE "expectedDay" IS NOT NULL;

ALTER TABLE "sandbox"."SalaryReceipt"
    ADD COLUMN "verifiedAt" TIMESTAMPTZ(3),
    ADD COLUMN "creditedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN "payerId" VARCHAR(64),
    ADD COLUMN "payerBankName" VARCHAR(160),
    ADD COLUMN "reviewReason" VARCHAR(16),
    ADD COLUMN "reviewExpectedMinor" BIGINT;

-- Keep existing paid dates, journals, and cycle assignments intact.
UPDATE "sandbox"."SalaryReceipt" AS receipt
SET "creditedAt" = journal."postedAt",
    "arrivalMonth" = CASE WHEN receipt."selectedMonth" IS NULL
       THEN to_char(journal."postedAt" AT TIME ZONE 'Africa/Lagos', 'YYYY-MM')
       ELSE receipt."arrivalMonth" END
FROM "sandbox"."LedgerJournal" AS journal
WHERE journal."receiptId" = receipt.id;

CREATE OR REPLACE FUNCTION "sandbox"."post_salary_receipt"(receipt_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO "sandbox"."LedgerJournal" ("receiptId", "customerId", "currency", "postedAt")
    SELECT id, "customerId", currency, "creditedAt" FROM "sandbox"."SalaryReceipt" WHERE id = receipt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salary receipt is missing' USING ERRCODE = '23503';
  END IF;
  INSERT INTO "sandbox"."LedgerEntry" ("receiptId", "customerId", "currency", "account", "side", "amountMinor")
    SELECT receipt.id, receipt."customerId", receipt.currency, movement.account, movement.side, receipt."amountMinor"
    FROM "sandbox"."SalaryReceipt" AS receipt
    CROSS JOIN (VALUES ('provider_clearing', 'debit'), ('salary_liability', 'credit')) AS movement(account, side)
    WHERE receipt.id = receipt_id;
END
$$;

DO $grant_runtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ("day") ON "sandbox"."SalaryPaydayChange" TO paysplit_sandbox_runtime;
  END IF;
END
$grant_runtime$;

COMMIT;
