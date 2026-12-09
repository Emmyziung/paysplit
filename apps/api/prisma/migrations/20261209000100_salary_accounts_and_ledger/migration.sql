-- CreateTable
CREATE TABLE "sandbox"."SalaryPreference" (
    "customerId" UUID NOT NULL,
    "expectedDay" INTEGER,
    "expectedAmountMinor" BIGINT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SalaryPreference_pkey" PRIMARY KEY ("customerId")
);

-- CreateTable
CREATE TABLE "sandbox"."SalaryAccount" (
    "customerId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "providerEmail" TEXT NOT NULL,
    "providerCustomerCode" TEXT,
    "providerAccountId" TEXT,
    "activatedAt" TIMESTAMPTZ(3),
    "accountDetails" TEXT,
    "accountLast4" VARCHAR(4),
    "bankName" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalaryAccount_pkey" PRIMARY KEY ("customerId")
);

-- CreateTable
CREATE TABLE "sandbox"."SalaryDepositCheck" (
    "reference" TEXT NOT NULL,
    "expectedAmountMinor" BIGINT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,

    CONSTRAINT "SalaryDepositCheck_pkey" PRIMARY KEY ("reference")
);

-- CreateTable
CREATE TABLE "sandbox"."SalaryReceipt" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "providerPaymentId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "paidAt" TIMESTAMPTZ(3) NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "classification" TEXT NOT NULL DEFAULT 'unclassified',
    "suggestedSalary" BOOLEAN NOT NULL DEFAULT false,
    "arrivalMonth" VARCHAR(7) NOT NULL,
    "previousMonth" VARCHAR(7),
    "previousMonthCutoff" TIMESTAMPTZ(3),
    "selectedMonth" VARCHAR(7),
    "reviewedAt" TIMESTAMPTZ(3),

    CONSTRAINT "SalaryReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sandbox"."LedgerJournal" (
    "receiptId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "postedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerJournal_pkey" PRIMARY KEY ("receiptId")
);

-- CreateTable
CREATE TABLE "sandbox"."LedgerEntry" (
    "receiptId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "account" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("receiptId","account")
);

-- CreateTable
CREATE TABLE "sandbox"."SalaryCycle" (
    "customerId" UUID NOT NULL,
    "month" VARCHAR(7) NOT NULL,
    "status" TEXT NOT NULL,
    "receiptId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalaryCycle_pkey" PRIMARY KEY ("customerId","month")
);

-- CreateIndex
CREATE UNIQUE INDEX "SalaryAccount_providerEmail_key" ON "sandbox"."SalaryAccount"("providerEmail");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryAccount_providerCustomerCode_key" ON "sandbox"."SalaryAccount"("providerCustomerCode");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryAccount_providerAccountId_key" ON "sandbox"."SalaryAccount"("providerAccountId");

-- CreateIndex
CREATE INDEX "SalaryAccount_status_dueAt_idx" ON "sandbox"."SalaryAccount"("status", "dueAt");

-- CreateIndex

-- CreateIndex
CREATE INDEX "SalaryDepositCheck_status_dueAt_idx" ON "sandbox"."SalaryDepositCheck"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryReceipt_providerPaymentId_key" ON "sandbox"."SalaryReceipt"("providerPaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryReceipt_reference_key" ON "sandbox"."SalaryReceipt"("reference");

-- CreateIndex
CREATE INDEX "SalaryReceipt_customerId_paidAt_id_idx" ON "sandbox"."SalaryReceipt"("customerId", "paidAt", "id");

-- CreateIndex
CREATE INDEX "SalaryReceipt_customerId_classification_selectedMonth_idx" ON "sandbox"."SalaryReceipt"("customerId", "classification", "selectedMonth");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryReceipt_id_customerId_key" ON "sandbox"."SalaryReceipt"("id", "customerId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerJournal_receiptId_customerId_key" ON "sandbox"."LedgerJournal"("receiptId", "customerId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerJournal_receiptId_customerId_currency_key" ON "sandbox"."LedgerJournal"("receiptId", "customerId", "currency");

-- CreateIndex
CREATE INDEX "LedgerEntry_customerId_account_idx" ON "sandbox"."LedgerEntry"("customerId", "account");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryCycle_receiptId_key" ON "sandbox"."SalaryCycle"("receiptId");

-- CreateIndex
CREATE INDEX "SalaryCycle_status_createdAt_idx" ON "sandbox"."SalaryCycle"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryCycle_receiptId_customerId_key" ON "sandbox"."SalaryCycle"("receiptId", "customerId");

-- AddForeignKey
ALTER TABLE "sandbox"."SalaryPreference" ADD CONSTRAINT "SalaryPreference_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "sandbox"."Customer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sandbox"."SalaryAccount" ADD CONSTRAINT "SalaryAccount_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "sandbox"."Customer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sandbox"."SalaryReceipt" ADD CONSTRAINT "SalaryReceipt_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "sandbox"."SalaryAccount"("customerId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sandbox"."LedgerJournal" ADD CONSTRAINT "LedgerJournal_receiptId_customerId_fkey" FOREIGN KEY ("receiptId", "customerId") REFERENCES "sandbox"."SalaryReceipt"("id", "customerId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sandbox"."LedgerEntry" ADD CONSTRAINT "LedgerEntry_receiptId_customerId_currency_fkey" FOREIGN KEY ("receiptId", "customerId", "currency") REFERENCES "sandbox"."LedgerJournal"("receiptId", "customerId", "currency") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sandbox"."LedgerEntry" ADD CONSTRAINT "LedgerEntry_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "sandbox"."SalaryAccount"("customerId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sandbox"."SalaryCycle" ADD CONSTRAINT "SalaryCycle_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "sandbox"."Customer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sandbox"."SalaryCycle" ADD CONSTRAINT "SalaryCycle_receiptId_customerId_fkey" FOREIGN KEY ("receiptId", "customerId") REFERENCES "sandbox"."SalaryReceipt"("id", "customerId") ON DELETE RESTRICT ON UPDATE RESTRICT;


CREATE TABLE "sandbox"."SalaryScan" (
    "id" INTEGER NOT NULL PRIMARY KEY CHECK ("id" = 1),
    "through" TIMESTAMPTZ(3) NOT NULL,
    "windowEnd" TIMESTAMPTZ(3),
    "page" INTEGER NOT NULL DEFAULT 1 CHECK ("page" >= 1),
    "dueAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "sandbox"."SalaryScan" ("id", "through") VALUES (1, CURRENT_TIMESTAMP);

ALTER TABLE "sandbox"."SalaryPreference"
  ADD CONSTRAINT "salary_preference_values" CHECK (
    ("expectedDay" IS NULL OR "expectedDay" BETWEEN 1 AND 31)
    AND ("expectedAmountMinor" IS NULL OR "expectedAmountMinor" BETWEEN 1 AND 999999999999999)
  );

ALTER TABLE "sandbox"."SalaryAccount"
  ADD CONSTRAINT "salary_account_status" CHECK ("status" IN ('pending', 'active', 'failed')),
  ADD CONSTRAINT "salary_account_active_details" CHECK (
    "status" <> 'active' OR (
      "providerCustomerCode" IS NOT NULL AND "providerAccountId" IS NOT NULL
      AND "accountDetails" IS NOT NULL AND "bankName" IS NOT NULL AND "activatedAt" IS NOT NULL
      AND "accountLast4" IS NOT NULL AND "accountLast4" ~ '^[0-9]{4}$'
    )
  );

ALTER TABLE "sandbox"."SalaryReceipt"
  ADD CONSTRAINT "salary_receipt_money" CHECK ("amountMinor" BETWEEN 1 AND 999999999999999 AND "currency" = 'NGN'),
  ADD CONSTRAINT "salary_receipt_classification" CHECK (
    "classification" IN ('unclassified', 'not_salary', 'salary')
    AND ("selectedMonth" IS NULL OR "classification" = 'salary')
    AND ("previousMonth" IS NULL) = ("previousMonthCutoff" IS NULL)
  );

ALTER TABLE "sandbox"."SalaryCycle"
  ADD CONSTRAINT "salary_cycle_state" CHECK (
    ("status" = 'queued' AND "receiptId" IS NOT NULL) OR ("status" = 'no_split' AND "receiptId" IS NULL)
  );

ALTER TABLE "sandbox"."LedgerEntry"
  ADD CONSTRAINT "salary_entry_money" CHECK ("amountMinor" > 0 AND "currency" = 'NGN'),
  ADD CONSTRAINT "salary_entry_account_side" CHECK (
    ("account" = 'provider_clearing' AND "side" = 'debit')
    OR ("account" = 'salary_liability' AND "side" = 'credit')
  );

CREATE FUNCTION "sandbox"."reject_posted_ledger_changes"()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Posted ledger rows are immutable' USING ERRCODE = '23514';
END
$$;

CREATE TRIGGER "ledger_journal_immutable" BEFORE UPDATE OR DELETE ON "sandbox"."LedgerJournal"
FOR EACH ROW EXECUTE FUNCTION "sandbox"."reject_posted_ledger_changes"();
CREATE TRIGGER "ledger_entry_immutable" BEFORE UPDATE OR DELETE ON "sandbox"."LedgerEntry"
FOR EACH ROW EXECUTE FUNCTION "sandbox"."reject_posted_ledger_changes"();

CREATE FUNCTION "sandbox"."check_salary_journal"()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM "sandbox"."SalaryReceipt" AS receipt
    JOIN "sandbox"."LedgerEntry" AS entry ON entry."receiptId" = receipt.id
    WHERE receipt.id = NEW."receiptId" AND receipt.currency = NEW.currency
    GROUP BY receipt.id
    HAVING count(*) = 2 AND bool_and(entry."amountMinor" = receipt."amountMinor")
      AND sum(CASE entry.side WHEN 'debit' THEN entry."amountMinor" ELSE -entry."amountMinor" END) = 0
  ) THEN
    RAISE EXCEPTION 'Salary journal does not balance to the receipt' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE CONSTRAINT TRIGGER "salary_journal_balanced" AFTER INSERT ON "sandbox"."LedgerJournal"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "sandbox"."check_salary_journal"();

CREATE FUNCTION "sandbox"."post_salary_receipt"(receipt_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO "sandbox"."LedgerJournal" ("receiptId", "customerId", "currency")
    SELECT id, "customerId", currency FROM "sandbox"."SalaryReceipt" WHERE id = receipt_id;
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

REVOKE ALL ON FUNCTION "sandbox"."post_salary_receipt"(uuid) FROM PUBLIC;

DO $grant_runtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT SELECT, UPDATE ON "sandbox"."SalaryScan" TO paysplit_sandbox_runtime;
    GRANT SELECT, INSERT, UPDATE ON "sandbox"."SalaryPreference", "sandbox"."SalaryAccount", "sandbox"."SalaryDepositCheck"
      TO paysplit_sandbox_runtime;
    GRANT SELECT, INSERT, UPDATE ("classification", "selectedMonth", "reviewedAt")
      ON "sandbox"."SalaryReceipt" TO paysplit_sandbox_runtime;
    GRANT SELECT, INSERT ON "sandbox"."SalaryCycle" TO paysplit_sandbox_runtime;
    GRANT SELECT ON "sandbox"."LedgerJournal", "sandbox"."LedgerEntry" TO paysplit_sandbox_runtime;
    GRANT EXECUTE ON FUNCTION "sandbox"."post_salary_receipt"(uuid) TO paysplit_sandbox_runtime;
  END IF;
END
$grant_runtime$;
