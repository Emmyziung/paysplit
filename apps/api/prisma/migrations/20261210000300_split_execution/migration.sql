ALTER TABLE "sandbox"."ConfigurationReview"
  DROP CONSTRAINT "ConfigurationReview_operation_check",
  ADD CONSTRAINT "ConfigurationReview_operation_check"
    CHECK ("operation" IN ('activate', 'resume', 'amend', 'bank_change', 'run_now'));

ALTER TABLE "sandbox"."SalaryCycle"
  ADD COLUMN "retryAt" TIMESTAMPTZ(3),
  DROP CONSTRAINT "salary_cycle_state",
  ADD CONSTRAINT "salary_cycle_state" CHECK (
    ("status" IN ('queued', 'completed', 'blocked') AND "receiptId" IS NOT NULL)
    OR ("status" = 'no_split' AND "receiptId" IS NULL)
  );

CREATE TABLE "sandbox"."SplitExecution" (
  "id" UUID PRIMARY KEY,
  "customerId" UUID NOT NULL,
  "receiptId" UUID NOT NULL UNIQUE,
  "month" VARCHAR(7) NOT NULL CHECK ("month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  "trigger" VARCHAR(10) NOT NULL CHECK ("trigger" IN ('automatic', 'manual')),
  "status" VARCHAR(16) NOT NULL CHECK ("status" IN ('successful', 'partial', 'no_allocation')),
  "originalMinor" BIGINT NOT NULL CHECK ("originalMinor" > 0),
  "allocatedMinor" BIGINT NOT NULL CHECK ("allocatedMinor" BETWEEN 0 AND "originalMinor"),
  "executedAt" TIMESTAMPTZ(3) NOT NULL,
  "claimedAt" TIMESTAMPTZ(3),
  UNIQUE ("id", "customerId"),
  FOREIGN KEY ("receiptId", "customerId") REFERENCES "sandbox"."LedgerJournal" ("receiptId", "customerId") ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK (("claimedAt" IS NOT NULL) = ("allocatedMinor" > 0)),
  CHECK (("status" = 'no_allocation') = ("allocatedMinor" = 0)),
  CHECK ("trigger" = 'automatic' OR "allocatedMinor" > 0)
);
CREATE UNIQUE INDEX "one_automatic_execution_per_cycle"
  ON "sandbox"."SplitExecution" ("customerId", "month") WHERE "trigger" = 'automatic';
CREATE INDEX "SplitExecution_customerId_executedAt_id_idx" ON "sandbox"."SplitExecution" ("customerId", "executedAt", "id");

CREATE TABLE "sandbox"."SplitOutcome" (
  "id" UUID PRIMARY KEY,
  "executionId" UUID NOT NULL,
  "customerId" UUID NOT NULL,
  "ruleId" UUID NOT NULL,
  "revision" INTEGER NOT NULL,
  "ruleName" TEXT NOT NULL,
  "destinationId" UUID NOT NULL,
  "destinationName" TEXT NOT NULL,
  "destinationKind" VARCHAR(16) NOT NULL CHECK ("destinationKind" IN ('wallet', 'beneficiary')),
  "priority" INTEGER NOT NULL CHECK ("priority" BETWEEN 1 AND 10),
  "position" INTEGER NOT NULL CHECK ("position" > 0),
  "fixedMinor" BIGINT,
  "basisPoints" INTEGER,
  "requestedMinor" BIGINT NOT NULL CHECK ("requestedMinor" >= 0),
  "actualMinor" BIGINT NOT NULL CHECK ("actualMinor" >= 0),
  "reason" VARCHAR(32) CHECK ("reason" IN ('insufficient_funds', 'rounded_to_zero', 'beneficiary_unavailable')),
  UNIQUE ("id", "customerId"),
  UNIQUE ("executionId", "position"),
  FOREIGN KEY ("executionId", "customerId") REFERENCES "sandbox"."SplitExecution" ("id", "customerId") ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY ("customerId", "ruleId", "revision") REFERENCES "sandbox"."SplitRuleRevision" ("customerId", "ruleId", "number") ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY ("customerId", "destinationId") REFERENCES "sandbox"."Destination" ("customerId", "id") ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK (("fixedMinor" IS NULL) <> ("basisPoints" IS NULL)),
  CHECK (("reason" IS NULL AND "destinationKind" = 'wallet' AND "actualMinor" > 0 AND "actualMinor" = "requestedMinor")
    OR ("reason" IS NOT NULL AND "actualMinor" = 0))
);

CREATE TABLE "sandbox"."WalletAllocationEntry" (
  "outcomeId" UUID NOT NULL,
  "customerId" UUID NOT NULL,
  "destinationId" UUID,
  "account" VARCHAR(20) NOT NULL,
  "side" VARCHAR(6) NOT NULL,
  "currency" VARCHAR(3) NOT NULL CHECK ("currency" = 'NGN'),
  "amountMinor" BIGINT NOT NULL CHECK ("amountMinor" > 0),
  "postedAt" TIMESTAMPTZ(3) NOT NULL,
  PRIMARY KEY ("outcomeId", "account"),
  FOREIGN KEY ("outcomeId", "customerId") REFERENCES "sandbox"."SplitOutcome" ("id", "customerId") ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY ("customerId", "destinationId") REFERENCES "sandbox"."Destination" ("customerId", "id") ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK (("account" = 'salary_liability' AND "side" = 'debit' AND "destinationId" IS NULL)
    OR ("account" = 'wallet_liability' AND "side" = 'credit' AND "destinationId" IS NOT NULL))
);
CREATE INDEX "WalletAllocationEntry_customerId_account_destinationId_idx"
  ON "sandbox"."WalletAllocationEntry" ("customerId", "account", "destinationId");

CREATE VIEW "sandbox"."CustomerLedgerMovement" AS
  SELECT "customerId", NULL::uuid AS "destinationId", "account", "side", "currency", "amountMinor"
    FROM "sandbox"."LedgerEntry"
  UNION ALL
  SELECT "customerId", "destinationId", "account", "side", "currency", "amountMinor"
    FROM "sandbox"."WalletAllocationEntry";

CREATE FUNCTION "sandbox"."post_wallet_allocation"(allocation_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  allocation RECORD;
  available numeric;
BEGIN
  SELECT o."customerId", o."destinationId", o."actualMinor", e."executedAt"
  INTO STRICT allocation
  FROM "sandbox"."SplitOutcome" o
  JOIN "sandbox"."SplitExecution" e ON e.id = o."executionId" AND e."customerId" = o."customerId"
  JOIN "sandbox"."Destination" d ON d.id = o."destinationId" AND d."customerId" = o."customerId"
  WHERE o.id = allocation_id AND o."actualMinor" > 0 AND d.kind = 'wallet' AND d."archivedAt" IS NULL;

  PERFORM id FROM "sandbox"."Customer" WHERE id = allocation."customerId" FOR UPDATE;
  SELECT coalesce(sum(CASE side WHEN 'credit' THEN "amountMinor" ELSE -"amountMinor" END), 0)
    INTO available FROM "sandbox"."CustomerLedgerMovement"
    WHERE "customerId" = allocation."customerId" AND account = 'salary_liability';
  IF allocation."actualMinor" > available THEN
    RAISE EXCEPTION 'Wallet allocation exceeds salary balance' USING ERRCODE = '23514';
  END IF;
  INSERT INTO "sandbox"."WalletAllocationEntry" VALUES
    (allocation_id, allocation."customerId", NULL, 'salary_liability', 'debit', 'NGN',
      allocation."actualMinor", allocation."executedAt"),
    (allocation_id, allocation."customerId", allocation."destinationId", 'wallet_liability', 'credit', 'NGN',
      allocation."actualMinor", allocation."executedAt");
END
$$;
REVOKE ALL ON FUNCTION "sandbox"."post_wallet_allocation"(uuid) FROM PUBLIC;

CREATE FUNCTION "sandbox"."check_split_execution"()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "sandbox"."SalaryReceipt" r
    WHERE r.id = NEW."receiptId" AND r."customerId" = NEW."customerId"
      AND r.classification = 'salary' AND r."selectedMonth" = NEW.month
      AND r."amountMinor" = NEW."originalMinor"
  ) OR (
    NEW.trigger = 'automatic' AND NOT EXISTS (
      SELECT 1 FROM "sandbox"."SalaryCycle" c WHERE c."customerId" = NEW."customerId"
        AND c.month = NEW.month AND c."receiptId" = NEW."receiptId" AND c.status = 'completed'
    )
  ) OR (
    NEW.trigger = 'manual' AND EXISTS (
      SELECT 1 FROM "sandbox"."SalaryCycle" c WHERE c."receiptId" = NEW."receiptId"
    )
  ) OR NEW."allocatedMinor" <> (
    SELECT coalesce(sum("actualMinor"), 0) FROM "sandbox"."SplitOutcome" WHERE "executionId" = NEW.id
  ) THEN
    RAISE EXCEPTION 'Split execution is inconsistent with its source or allocations' USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "sandbox"."SplitOutcome" o
    LEFT JOIN "sandbox"."WalletAllocationEntry" p ON p."outcomeId" = o.id
    WHERE o."executionId" = NEW.id
    GROUP BY o.id
    HAVING count(p."outcomeId") <> CASE WHEN o."actualMinor" > 0 THEN 2 ELSE 0 END
      OR coalesce(sum(CASE p.side WHEN 'debit' THEN p."amountMinor" ELSE 0 END), 0) <> o."actualMinor"
      OR coalesce(sum(CASE p.side WHEN 'credit' THEN p."amountMinor" ELSE 0 END), 0) <> o."actualMinor"
      OR count(*) FILTER (WHERE p.side = 'credit' AND p."destinationId" <> o."destinationId") > 0
  ) THEN
    RAISE EXCEPTION 'Split outcome is inconsistent with its postings' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE CONSTRAINT TRIGGER "split_execution_balanced" AFTER INSERT ON "sandbox"."SplitExecution"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "sandbox"."check_split_execution"();

-- Outcomes may be appended only in the transaction that creates their immutable execution.
CREATE FUNCTION "sandbox"."require_new_split_execution"()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "sandbox"."SplitExecution"
    WHERE id = NEW."executionId" AND xmin::text::bigint = mod(pg_current_xact_id()::text::numeric, 4294967296)
  ) THEN
    RAISE EXCEPTION 'Split execution is already final' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER "split_outcomes_only_at_execution" BEFORE INSERT ON "sandbox"."SplitOutcome"
  FOR EACH ROW EXECUTE FUNCTION "sandbox"."require_new_split_execution"();

CREATE TRIGGER "split_execution_immutable" BEFORE UPDATE OR DELETE ON "sandbox"."SplitExecution"
  FOR EACH ROW EXECUTE FUNCTION "sandbox"."reject_posted_ledger_changes"();
CREATE TRIGGER "split_outcome_immutable" BEFORE UPDATE OR DELETE ON "sandbox"."SplitOutcome"
  FOR EACH ROW EXECUTE FUNCTION "sandbox"."reject_posted_ledger_changes"();
CREATE TRIGGER "wallet_allocation_entry_immutable" BEFORE UPDATE OR DELETE ON "sandbox"."WalletAllocationEntry"
  FOR EACH ROW EXECUTE FUNCTION "sandbox"."reject_posted_ledger_changes"();

DO $grant_runtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT SELECT, INSERT ON "sandbox"."SplitExecution", "sandbox"."SplitOutcome" TO paysplit_sandbox_runtime;
    GRANT SELECT ON "sandbox"."WalletAllocationEntry", "sandbox"."CustomerLedgerMovement" TO paysplit_sandbox_runtime;
    GRANT UPDATE ("status", "retryAt") ON "sandbox"."SalaryCycle" TO paysplit_sandbox_runtime;
    GRANT EXECUTE ON FUNCTION "sandbox"."post_wallet_allocation"(uuid) TO paysplit_sandbox_runtime;
  END IF;
END
$grant_runtime$;
