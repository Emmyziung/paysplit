ALTER TABLE "sandbox"."SalaryAccount"
  ADD COLUMN "closureRequestedAt" timestamptz(3),
  ADD COLUMN "closureUnassignedAt" timestamptz(3),
  ADD COLUMN "closureCompletedAt" timestamptz(3),
  ADD COLUMN "closureDueAt" timestamptz(3),
  ADD COLUMN "closureAttempts" integer NOT NULL DEFAULT 0,
  ADD COLUMN "closureIssue" text,
  ADD CONSTRAINT "salary_account_closure_state" CHECK (
    ("closureRequestedAt" IS NOT NULL OR
      ("closureUnassignedAt" IS NULL AND "closureCompletedAt" IS NULL AND "closureDueAt" IS NULL AND "closureAttempts" = 0 AND "closureIssue" IS NULL))
    AND ("closureRequestedAt" IS NULL OR ("providerAccountId" IS NOT NULL AND "providerCustomerCode" IS NOT NULL))
    AND ("closureDueAt" IS NULL OR "closureIssue" IS NULL)
    AND ("closureCompletedAt" IS NULL OR ("closureUnassignedAt" IS NOT NULL AND "closureDueAt" IS NULL AND "closureIssue" IS NULL))
    AND ("closureIssue" IS NULL OR "closureIssue" IN ('funds', 'money_pending', 'provider'))
    AND "closureAttempts" >= 0
  );
CREATE INDEX "SalaryAccount_closureDueAt_idx" ON "sandbox"."SalaryAccount" ("closureDueAt");
