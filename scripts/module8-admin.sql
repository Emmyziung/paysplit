\set ON_ERROR_STOP on
-- Run as the assessment database owner. Supply auth_user_id in both modes.
-- Provision with first_name, last_name, and can_pay_in. For an existing admin supply disable and can_pay_in.
BEGIN;
SELECT set_config('paysplit.admin.provision_id', :'auth_user_id', true);
\if :{?disable}
WITH changed AS (
  UPDATE sandbox."Admin" SET "canPayIn" = :'can_pay_in'::boolean,
    "disabledAt" = CASE WHEN :'disable'::boolean THEN now() ELSE NULL END,
    "credentialVersion" = "credentialVersion" + 1
  WHERE "supabaseUserId" = :'auth_user_id'::uuid
  RETURNING id
), revoked AS (
  UPDATE sandbox."AdminSession" SET "revokedAt" = now()
  WHERE "adminId" IN (SELECT id FROM changed) AND "revokedAt" IS NULL
)
INSERT INTO sandbox."AdminAudit" (id, "adminId", "targetId", "requestId", action, outcome)
SELECT gen_random_uuid(), NULL, id, gen_random_uuid()::text, 'operator_access_change',
  CASE WHEN :'disable'::boolean THEN 'disabled' WHEN :'can_pay_in'::boolean THEN 'pay_in_operator' ELSE 'inspection_only' END
FROM changed;
\else
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM auth.users WHERE id = current_setting('paysplit.admin.provision_id')::uuid
      AND email IS NOT NULL AND email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Provisioning requires a verified Supabase Auth email';
  END IF;
END;
$$;
WITH provisioned AS (
  INSERT INTO sandbox."Admin" (id, "supabaseUserId", email, "firstName", "lastName", "canPayIn")
  SELECT gen_random_uuid(), id, lower(email), :'first_name', :'last_name', :'can_pay_in'::boolean
  FROM auth.users WHERE id = :'auth_user_id'::uuid
  RETURNING id
)
INSERT INTO sandbox."AdminAudit" (id, "adminId", "targetId", "requestId", action, outcome)
SELECT gen_random_uuid(), NULL, id, gen_random_uuid()::text, 'operator_provision', 'success' FROM provisioned;
\endif
COMMIT;
