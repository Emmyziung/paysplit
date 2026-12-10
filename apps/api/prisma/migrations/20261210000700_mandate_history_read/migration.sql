DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT SELECT (status, "fixedMinor", "basisPoints", priority) ON sandbox."SplitRuleRevision" TO paysplit_sandbox_runtime;
  END IF;
END $$;
