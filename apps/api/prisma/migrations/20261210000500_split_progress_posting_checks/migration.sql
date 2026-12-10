-- Keep the original receipt claim checks while validating deferred Wallet work against its resolution.
CREATE OR REPLACE FUNCTION "sandbox"."check_split_execution"()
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
    WHERE o."executionId" = NEW.id AND NOT o.planned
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

CREATE FUNCTION "sandbox"."check_split_resolution"()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  plan_row "sandbox"."SplitOutcome"%ROWTYPE;
  expected bigint;
  entry_count integer;
  debit numeric;
  credit numeric;
  incorrect_destination boolean;
BEGIN
  SELECT * INTO STRICT plan_row FROM "sandbox"."SplitOutcome"
    WHERE id = NEW."outcomeId" AND "customerId" = NEW."customerId";
  IF NOT plan_row.planned OR (NEW.reason IS NULL AND plan_row."destinationKind" <> 'wallet')
    OR EXISTS (SELECT FROM "sandbox"."BeneficiaryPayout" WHERE "outcomeId" = NEW."outcomeId") THEN
    RAISE EXCEPTION 'Split resolution does not match its planned outcome' USING ERRCODE = '23514';
  END IF;
  expected := CASE WHEN NEW.reason IS NULL THEN plan_row."requestedMinor" ELSE 0 END;
  SELECT count(*), coalesce(sum("amountMinor") FILTER (WHERE side = 'debit'), 0),
    coalesce(sum("amountMinor") FILTER (WHERE side = 'credit'), 0),
    coalesce(bool_or(side = 'credit' AND "destinationId" <> plan_row."destinationId"), false)
  INTO entry_count, debit, credit, incorrect_destination
  FROM "sandbox"."WalletAllocationEntry" WHERE "outcomeId" = NEW."outcomeId";

  IF entry_count <> (CASE WHEN expected > 0 THEN 2 ELSE 0 END)
     OR debit <> expected OR credit <> expected OR incorrect_destination
     OR (NEW.reason IS NULL AND expected = 0) THEN
    RAISE EXCEPTION 'Split resolution is inconsistent with its postings' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE CONSTRAINT TRIGGER split_resolution_balanced AFTER INSERT ON "sandbox"."SplitResolution"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "sandbox"."check_split_resolution"();
