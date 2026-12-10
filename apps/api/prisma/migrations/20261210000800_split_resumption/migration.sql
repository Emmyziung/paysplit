ALTER TABLE sandbox."BeneficiaryPayout" ADD COLUMN "resumeAt" timestamptz(3);
CREATE INDEX payout_resume_due ON sandbox."BeneficiaryPayout" ("resumeAt") WHERE "resumeAt" IS NOT NULL;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT UPDATE ("resumeAt") ON sandbox."BeneficiaryPayout" TO paysplit_sandbox_runtime;
  END IF;
END $$;
