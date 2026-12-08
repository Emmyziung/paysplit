DO $grant_runtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT SELECT ON "sandbox"."Check" TO paysplit_sandbox_runtime;
    GRANT UPDATE ("completedAt") ON "sandbox"."Check" TO paysplit_sandbox_runtime;
    GRANT INSERT ON "sandbox"."ProviderEvent" TO paysplit_sandbox_runtime;
  END IF;
END
$grant_runtime$;
