DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT SELECT (provider, type, reference) ON sandbox."ProviderEvent" TO paysplit_sandbox_runtime;
  END IF;
END $$;
