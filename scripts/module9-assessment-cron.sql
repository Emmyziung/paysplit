-- Run on the Supabase assessment project after the Module 9 migration and API deployment.
-- Preserve the existing job, provider callback, and Vault credential.
SELECT cron.alter_job(jobid, command := $command$
SELECT net.http_post(
  url := 'https://paysplit-sandbox-api.onrender.com/internal/cron',
  headers := jsonb_build_object('Authorization', 'Bearer ' || decrypted_secret, 'Content-Type', 'application/json'),
  body := '{}'::jsonb, timeout_milliseconds := 75000
)
FROM vault.decrypted_secrets
WHERE name = 'paysplit_module1_cron_token'
  AND (
    EXISTS (
      SELECT FROM sandbox."VerificationAttempt"
      WHERE "providerSessionId" IS NOT NULL AND "supersededAt" IS NULL AND (
        "refreshAt" <= now() OR (status = 'approved' AND "refreshAt" IS NULL
          AND ("reviewedAt" IS NULL OR "reviewedAt" <= now() - interval '23 hours'))
      )
        AND ("claimUntil" IS NULL OR "claimUntil" <= now())
    )
    OR EXISTS (
      SELECT FROM sandbox."Customer" customer
      JOIN sandbox."VerificationAttempt" attempt ON attempt."customerId" = customer.id
      LEFT JOIN sandbox."SalaryAccount" account ON account."customerId" = customer.id
      WHERE customer.country = 'NG' AND customer."disabledAt" IS NULL AND customer."recoveryPendingAt" IS NULL
        AND customer."firstName" IS NOT NULL AND customer."lastName" IS NOT NULL AND customer.phone IS NOT NULL
        AND attempt.country = 'NG' AND attempt.status = 'approved' AND attempt."supersededAt" IS NULL AND attempt."refreshAt" IS NULL
        AND attempt."reviewedAt" > now() - interval '24 hours'
        AND (account."customerId" IS NULL OR (account.status = 'pending' AND account."dueAt" <= now()))
    )
    OR EXISTS (
      SELECT FROM sandbox."SalaryDepositCheck" WHERE status = 'pending' AND "dueAt" <= now()
    )
    OR EXISTS (
      SELECT FROM sandbox."SalaryCycle"
      WHERE status = 'queued' AND ("retryAt" IS NULL OR "retryAt" <= now())
    )
    OR EXISTS (
      SELECT FROM sandbox."BeneficiaryPayout"
      WHERE "resumeAt" <= now() OR ("dueAt" <= now() AND ("leasedUntil" IS NULL OR "leasedUntil" <= now()))
    )
    OR EXISTS (
      SELECT FROM sandbox."CustomerNotification"
      WHERE "emailState" = 'pending' AND "emailDueAt" <= now()
        AND ("emailLeaseUntil" IS NULL OR "emailLeaseUntil" <= now())
    )
    OR EXISTS (
      SELECT FROM sandbox."CustomerNotificationScan" WHERE id = 1 AND "dueAt" <= now()
    )
    OR EXISTS (
      SELECT FROM sandbox."SalaryAccount" WHERE "closureDueAt" <= now()
    )
    OR (
      EXISTS (SELECT FROM sandbox."SalaryAccount" WHERE status = 'active')
      AND EXISTS (SELECT FROM sandbox."SalaryScan" WHERE id = 1 AND "dueAt" <= now())
    )
  );
$command$)
FROM cron.job
WHERE jobname = 'paysplit-kyc-reconcile';
