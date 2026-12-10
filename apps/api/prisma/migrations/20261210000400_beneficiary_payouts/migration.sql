ALTER TABLE "sandbox"."SplitExecution"
  DROP CONSTRAINT "SplitExecution_status_check",
  DROP CONSTRAINT "SplitExecution_check1",
  DROP CONSTRAINT "SplitExecution_check2",
  DROP CONSTRAINT "SplitExecution_check3",
  ADD CONSTRAINT split_claim_shape CHECK (
    ("status" = 'pending' AND "claimedAt" IS NOT NULL AND "allocatedMinor" = 0)
    OR ("status" IN ('successful', 'partial') AND "claimedAt" IS NOT NULL AND "allocatedMinor" > 0)
    OR ("status" = 'no_allocation' AND "trigger" = 'automatic' AND "claimedAt" IS NULL AND "allocatedMinor" = 0)
  );

ALTER TABLE "sandbox"."SplitOutcome" ADD COLUMN "planned" boolean NOT NULL DEFAULT false,
  ADD COLUMN "availableMinor" bigint CHECK ("availableMinor" >= 0),
  DROP CONSTRAINT "SplitOutcome_check1",
  DROP CONSTRAINT "SplitOutcome_reason_check",
  ADD CONSTRAINT "SplitOutcome_reason_check" CHECK (reason IN ('insufficient_funds', 'rounded_to_zero', 'beneficiary_unavailable', 'payout_limit')),
  ADD CONSTRAINT split_outcome_shape CHECK (
    ("planned" AND "actualMinor" = 0 AND reason IS NULL)
    OR (NOT "planned" AND (("actualMinor" = 0 AND reason IS NOT NULL)
      OR ("actualMinor" > 0 AND "actualMinor" = "requestedMinor" AND reason IS NULL AND "destinationKind" = 'wallet')))
  );

CREATE TABLE "sandbox"."SplitResolution" (
  "outcomeId" uuid PRIMARY KEY,
  "customerId" uuid NOT NULL,
  "availableMinor" bigint NOT NULL CHECK ("availableMinor" >= 0),
  reason text CHECK (reason IN ('insufficient_funds', 'rounded_to_zero', 'beneficiary_unavailable', 'payout_limit', 'authorization_changed')),
  "resolvedAt" timestamptz(3) NOT NULL,
  UNIQUE ("outcomeId", "customerId"),
  FOREIGN KEY ("outcomeId", "customerId") REFERENCES "sandbox"."SplitOutcome" (id, "customerId") ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE TABLE "sandbox"."BeneficiaryPayout" (
  "outcomeId" uuid PRIMARY KEY,
  "customerId" uuid NOT NULL,
  reference varchar(50) NOT NULL UNIQUE CHECK (reference = 'psp-' || "outcomeId"::text),
  "amountMinor" bigint NOT NULL CHECK ("amountMinor" BETWEEN 5000 AND 1000000000),
  "createdAt" timestamptz(3) NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'retrying', 'confirmed', 'failed', 'reversed')),
  "dueAt" timestamptz(3),
  "leasedUntil" timestamptz(3),
  "leaseId" uuid,
  "attempts" integer NOT NULL DEFAULT 0 CHECK ("attempts" BETWEEN 0 AND 2),
  "checks" integer NOT NULL DEFAULT 0 CHECK ("checks" >= 0),
  "eventVersion" integer NOT NULL DEFAULT 0 CHECK ("eventVersion" >= 0),
  "reversalSignalled" boolean NOT NULL DEFAULT false,
  "providerRecipientId" bigint,
  "providerRecipientCode" text,
  "providerTransferCode" text UNIQUE,
  "merchantFeeMinor" bigint CHECK ("merchantFeeMinor" >= 0),
  "issue" text,
  CHECK (("leaseId" IS NULL) = ("leasedUntil" IS NULL)),
  CHECK (("providerRecipientId" IS NULL) = ("providerRecipientCode" IS NULL)),
  CHECK ("providerRecipientId" IS NULL OR "providerRecipientId" > 0),
  CHECK ("attempts" = 0 OR "providerRecipientId" IS NOT NULL),
  FOREIGN KEY ("outcomeId", "customerId") REFERENCES "sandbox"."SplitOutcome" (id, "customerId") ON UPDATE RESTRICT ON DELETE RESTRICT,
  UNIQUE ("outcomeId", "customerId")
);
CREATE INDEX "BeneficiaryPayout_dueAt_idx" ON "sandbox"."BeneficiaryPayout" ("dueAt") WHERE "dueAt" IS NOT NULL;
CREATE INDEX "BeneficiaryPayout_customerId_status_idx" ON "sandbox"."BeneficiaryPayout" ("customerId", status);

CREATE TABLE "sandbox"."PayoutDispatch" (
  id integer PRIMARY KEY CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO "sandbox"."PayoutDispatch" (id) VALUES (1);
CREATE FUNCTION "sandbox"."payout_dispatch_allowed"()
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT enabled FROM "sandbox"."PayoutDispatch" WHERE id = 1 FOR SHARE
$$;
REVOKE ALL ON FUNCTION "sandbox"."payout_dispatch_allowed"() FROM PUBLIC;

CREATE TABLE "sandbox"."PayoutEntry" (
  "outcomeId" uuid NOT NULL,
  "customerId" uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('settlement', 'reversal')),
  account text NOT NULL CHECK (account IN ('salary_liability', 'paystack_clearing')),
  side text NOT NULL CHECK (
    (side = 'debit' AND (kind = 'settlement') = (account = 'salary_liability'))
    OR (side = 'credit' AND (kind = 'reversal') = (account = 'salary_liability'))
  ),
  currency varchar(3) NOT NULL CHECK (currency = 'NGN'),
  "amountMinor" bigint NOT NULL CHECK ("amountMinor" > 0),
  "postedAt" timestamptz(3) NOT NULL,
  PRIMARY KEY ("outcomeId", kind, account),
  FOREIGN KEY ("outcomeId", "customerId") REFERENCES "sandbox"."BeneficiaryPayout" ("outcomeId", "customerId") ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX "PayoutEntry_customerId_account_idx" ON "sandbox"."PayoutEntry" ("customerId", account);

CREATE TRIGGER split_resolution_immutable BEFORE UPDATE OR DELETE ON "sandbox"."SplitResolution"
  FOR EACH ROW EXECUTE FUNCTION "sandbox"."reject_posted_ledger_changes"();
CREATE TRIGGER payout_entry_immutable BEFORE UPDATE OR DELETE ON "sandbox"."PayoutEntry"
  FOR EACH ROW EXECUTE FUNCTION "sandbox"."reject_posted_ledger_changes"();

CREATE OR REPLACE VIEW "sandbox"."CustomerLedgerMovement" AS
  SELECT "customerId", NULL::uuid AS "destinationId", "account", "side", "currency", "amountMinor" FROM "sandbox"."LedgerEntry"
  UNION ALL
  SELECT "customerId", "destinationId", "account", "side", "currency", "amountMinor" FROM "sandbox"."WalletAllocationEntry"
  UNION ALL
  SELECT "customerId", NULL::uuid, account, side, currency, "amountMinor" FROM "sandbox"."PayoutEntry";

CREATE FUNCTION "sandbox"."salary_funds"(owner_id uuid)
RETURNS TABLE (balance numeric, held numeric) LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT
    (SELECT coalesce(sum(CASE side WHEN 'credit' THEN "amountMinor" ELSE -"amountMinor" END), 0)
      FROM "sandbox"."CustomerLedgerMovement" WHERE "customerId" = owner_id AND account = 'salary_liability'),
    (SELECT coalesce(sum("amountMinor"), 0) FROM "sandbox"."BeneficiaryPayout"
      WHERE "customerId" = owner_id AND status IN ('pending', 'retrying'))
$$;
REVOKE ALL ON FUNCTION "sandbox"."salary_funds"(uuid) FROM PUBLIC;

CREATE FUNCTION "sandbox"."check_payout_reservation"()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE previous numeric;
BEGIN
  PERFORM id FROM "sandbox"."Customer" WHERE id = NEW."customerId" FOR UPDATE;
  SELECT funds.balance - funds.held INTO previous FROM "sandbox"."salary_funds"(NEW."customerId") funds;
  IF NEW.status <> 'pending' OR NEW.attempts <> 0 OR NEW."amountMinor" > previous OR NOT EXISTS (
    SELECT 1 FROM "sandbox"."SplitOutcome" o
    WHERE o.id = NEW."outcomeId" AND o."customerId" = NEW."customerId" AND o."requestedMinor" = NEW."amountMinor"
      AND o.planned AND o."destinationKind" = 'beneficiary'
  ) THEN
    RAISE EXCEPTION 'Invalid payout reservation' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER payout_reservation BEFORE INSERT ON "sandbox"."BeneficiaryPayout"
  FOR EACH ROW EXECUTE FUNCTION "sandbox"."check_payout_reservation"();

CREATE OR REPLACE FUNCTION "sandbox"."post_wallet_allocation"(allocation_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  allocation RECORD;
  available numeric;
BEGIN
  SELECT o."customerId", o."destinationId",
    CASE WHEN o.planned THEN o."requestedMinor" ELSE o."actualMinor" END AS amount,
    CASE WHEN o.planned THEN s."resolvedAt" ELSE e."executedAt" END AS posted
  INTO STRICT allocation
  FROM "sandbox"."SplitOutcome" o
  JOIN "sandbox"."SplitExecution" e ON e.id = o."executionId" AND e."customerId" = o."customerId"
  JOIN "sandbox"."Destination" d ON d.id = o."destinationId" AND d."customerId" = o."customerId"
  LEFT JOIN "sandbox"."SplitResolution" s ON s."outcomeId" = o.id
  WHERE o.id = allocation_id AND d.kind = 'wallet' AND d."archivedAt" IS NULL
    AND ((NOT o.planned AND o."actualMinor" > 0) OR (o.planned
      AND s."outcomeId" IS NOT NULL AND s.reason IS NULL AND o."requestedMinor" > 0));

  PERFORM id FROM "sandbox"."Customer" WHERE id = allocation."customerId" FOR UPDATE;
  SELECT balance - held INTO available FROM "sandbox"."salary_funds"(allocation."customerId");
  IF allocation.amount > available THEN
    RAISE EXCEPTION 'Wallet allocation exceeds spendable salary' USING ERRCODE = '23514';
  END IF;
  INSERT INTO "sandbox"."WalletAllocationEntry" VALUES
    (allocation_id, allocation."customerId", NULL, 'salary_liability', 'debit', 'NGN', allocation.amount, allocation.posted),
    (allocation_id, allocation."customerId", allocation."destinationId", 'wallet_liability', 'credit', 'NGN', allocation.amount, allocation.posted);
END
$$;

CREATE FUNCTION "sandbox"."post_payout"(outcome_id uuid, refunded boolean, posted timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  payout "sandbox"."BeneficiaryPayout"%ROWTYPE;
BEGIN
  SELECT * INTO STRICT payout FROM "sandbox"."BeneficiaryPayout" WHERE "outcomeId" = outcome_id;
  PERFORM id FROM "sandbox"."Customer" WHERE id = payout."customerId" FOR UPDATE;
  SELECT * INTO STRICT payout FROM "sandbox"."BeneficiaryPayout" WHERE "outcomeId" = outcome_id FOR UPDATE;
  IF payout.attempts = 0 OR payout."providerTransferCode" IS NULL
    OR payout.status NOT IN ('pending', 'retrying', 'confirmed', 'reversed') THEN
    RAISE EXCEPTION 'Payout cannot post in its current state' USING ERRCODE = '23514';
  END IF;
  INSERT INTO "sandbox"."PayoutEntry" VALUES
    (outcome_id, payout."customerId", 'settlement', 'salary_liability', 'debit', 'NGN', payout."amountMinor", posted),
    (outcome_id, payout."customerId", 'settlement', 'paystack_clearing', 'credit', 'NGN', payout."amountMinor", posted)
  ON CONFLICT DO NOTHING;
  IF refunded THEN
    INSERT INTO "sandbox"."PayoutEntry" VALUES
      (outcome_id, payout."customerId", 'reversal', 'paystack_clearing', 'debit', 'NGN', payout."amountMinor", posted),
      (outcome_id, payout."customerId", 'reversal', 'salary_liability', 'credit', 'NGN', payout."amountMinor", posted)
    ON CONFLICT DO NOTHING;
  END IF;
  UPDATE "sandbox"."BeneficiaryPayout" SET status = CASE WHEN refunded THEN 'reversed' ELSE 'confirmed' END
    WHERE "outcomeId" = outcome_id AND status <> 'reversed';
END
$$;
REVOKE ALL ON FUNCTION "sandbox"."post_payout"(uuid, boolean, timestamptz) FROM PUBLIC;

CREATE FUNCTION "sandbox"."check_split_plan"()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT FROM "sandbox"."SplitOutcome" WHERE "executionId" = NEW.id AND planned <> (NEW.status = 'pending'))
    OR (NEW.status = 'pending' AND NOT EXISTS (SELECT FROM "sandbox"."SplitOutcome" WHERE "executionId" = NEW.id)) THEN
    RAISE EXCEPTION 'Invalid split plan' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE CONSTRAINT TRIGGER split_plan_consistent AFTER INSERT ON "sandbox"."SplitExecution"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "sandbox"."check_split_plan"();

CREATE FUNCTION "sandbox"."check_payout_postings"()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  actual text;
  settlement_count integer;
  reversal_count integer;
BEGIN
  SELECT status INTO STRICT actual FROM "sandbox"."BeneficiaryPayout" WHERE "outcomeId" = NEW."outcomeId";
  SELECT count(*) FILTER (WHERE kind = 'settlement'), count(*) FILTER (WHERE kind = 'reversal')
  INTO settlement_count, reversal_count FROM "sandbox"."PayoutEntry" WHERE "outcomeId" = NEW."outcomeId";
  IF settlement_count <> (CASE WHEN actual IN ('confirmed', 'reversed') THEN 2 ELSE 0 END)
     OR reversal_count <> (CASE WHEN actual = 'reversed' THEN 2 ELSE 0 END) THEN
    RAISE EXCEPTION 'Payout status requires matching ledger entries' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE CONSTRAINT TRIGGER payout_postings_consistent AFTER INSERT OR UPDATE OF status ON "sandbox"."BeneficiaryPayout"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "sandbox"."check_payout_postings"();

DO $grant_runtime$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT SELECT ("customerId", "ruleId", number, "destinationId", "recipientNumber")
      ON "sandbox"."SplitRuleRevision" TO paysplit_sandbox_runtime;
    GRANT SELECT, INSERT ON "sandbox"."BeneficiaryPayout", "sandbox"."SplitResolution" TO paysplit_sandbox_runtime;
    GRANT UPDATE (status, "dueAt", "leasedUntil", "leaseId", attempts, checks, "eventVersion", "reversalSignalled",
      "providerRecipientId", "providerRecipientCode", "providerTransferCode", "merchantFeeMinor", issue)
      ON "sandbox"."BeneficiaryPayout" TO paysplit_sandbox_runtime;
    GRANT SELECT ON "sandbox"."PayoutEntry" TO paysplit_sandbox_runtime;
    GRANT EXECUTE ON FUNCTION "sandbox"."payout_dispatch_allowed"() TO paysplit_sandbox_runtime;
    GRANT EXECUTE ON FUNCTION "sandbox"."salary_funds"(uuid), "sandbox"."post_payout"(uuid, boolean, timestamptz) TO paysplit_sandbox_runtime;
  END IF;
END
$grant_runtime$;
