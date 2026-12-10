CREATE TABLE "sandbox"."Admin" (
  "id" UUID PRIMARY KEY,
  "supabaseUserId" UUID NOT NULL UNIQUE,
  "email" TEXT NOT NULL UNIQUE,
  "firstName" TEXT NOT NULL,
  "lastName" TEXT NOT NULL,
  "phone" VARCHAR(16),
  "canPayIn" BOOLEAN NOT NULL DEFAULT FALSE,
  "factorId" UUID,
  "credentialVersion" INTEGER NOT NULL DEFAULT 0,
  "disabledAt" TIMESTAMPTZ(3),
  "recoveryPendingAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (email = lower(email))
);

CREATE TABLE "sandbox"."AdminSession" (
  digest TEXT PRIMARY KEY,
  "adminId" UUID NOT NULL REFERENCES "sandbox"."Admin"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  version INTEGER NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL,
  "lastSeenAt" TIMESTAMPTZ(3) NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "revokedAt" TIMESTAMPTZ(3)
);
CREATE INDEX "AdminSession_adminId_revokedAt_idx" ON "sandbox"."AdminSession" ("adminId", "revokedAt");

CREATE TABLE "sandbox"."AdminChallenge" (
  digest TEXT PRIMARY KEY,
  "adminId" UUID NOT NULL REFERENCES "sandbox"."Admin"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  version INTEGER NOT NULL,
  proof TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "AdminChallenge_expiresAt_idx" ON "sandbox"."AdminChallenge" ("expiresAt");

CREATE TABLE "sandbox"."AdminAudit" (
  id UUID PRIMARY KEY,
  "adminId" UUID,
  "targetId" UUID,
  "requestId" TEXT NOT NULL,
  action TEXT NOT NULL,
  outcome TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AdminAudit_adminId_createdAt_idx" ON "sandbox"."AdminAudit" ("adminId", "createdAt");

-- Serialize registration and operator provisioning for the same provider identity.
CREATE FUNCTION "sandbox"."require_separate_account_identity"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, sandbox AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW."supabaseUserId"::text, 8));
  IF TG_TABLE_NAME = 'Admin' THEN
    IF EXISTS (SELECT 1 FROM "sandbox"."Customer" WHERE "supabaseUserId" = NEW."supabaseUserId" OR email = NEW.email) THEN
      RAISE EXCEPTION 'Identity belongs to a PaySplit customer';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM "sandbox"."Admin" WHERE "supabaseUserId" = NEW."supabaseUserId" OR email = NEW.email) THEN
    RAISE EXCEPTION 'Identity belongs to a PaySplit administrator';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "admin_identity_scope" BEFORE INSERT OR UPDATE OF "supabaseUserId", email ON "sandbox"."Admin"
FOR EACH ROW EXECUTE FUNCTION "sandbox"."require_separate_account_identity"();
CREATE TRIGGER "customer_identity_scope" BEFORE INSERT OR UPDATE OF "supabaseUserId", email ON "sandbox"."Customer"
FOR EACH ROW EXECUTE FUNCTION "sandbox"."require_separate_account_identity"();

DO $grant_runtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT SELECT ON "sandbox"."Admin" TO paysplit_sandbox_runtime;
    GRANT UPDATE ("firstName", "lastName", phone, "factorId", "credentialVersion", "recoveryPendingAt") ON "sandbox"."Admin" TO paysplit_sandbox_runtime;
    GRANT SELECT, INSERT, UPDATE ON "sandbox"."AdminSession" TO paysplit_sandbox_runtime;
    GRANT SELECT, INSERT, DELETE ON "sandbox"."AdminChallenge" TO paysplit_sandbox_runtime;
    GRANT INSERT ON "sandbox"."AdminAudit" TO paysplit_sandbox_runtime;
  END IF;
END
$grant_runtime$;
