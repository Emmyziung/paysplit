CREATE TABLE "sandbox"."Customer" (
  "id" UUID NOT NULL,
  "supabaseUserId" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "firstName" TEXT,
  "lastName" TEXT,
  "disabledAt" TIMESTAMPTZ(3),
  "recoveryPendingAt" TIMESTAMPTZ(3),
  "credentialVersion" INTEGER NOT NULL DEFAULT 0,
  "lastSignedInAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sandbox"."CustomerSession" (
  "digest" TEXT NOT NULL,
  "customerId" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL,
  "lastSeenAt" TIMESTAMPTZ(3) NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "revokedAt" TIMESTAMPTZ(3),
  CONSTRAINT "CustomerSession_pkey" PRIMARY KEY ("digest"),
  CONSTRAINT "CustomerSession_customerId_fkey" FOREIGN KEY ("customerId")
    REFERENCES "sandbox"."Customer" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE "sandbox"."AuthRateLimit" (
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AuthRateLimit_pkey" PRIMARY KEY ("key")
);

CREATE UNIQUE INDEX "Customer_supabaseUserId_key" ON "sandbox"."Customer" ("supabaseUserId");
CREATE UNIQUE INDEX "Customer_email_key" ON "sandbox"."Customer" ("email");
CREATE INDEX "CustomerSession_customerId_revokedAt_idx" ON "sandbox"."CustomerSession" ("customerId", "revokedAt");
CREATE INDEX "CustomerSession_expiresAt_idx" ON "sandbox"."CustomerSession" ("expiresAt");
CREATE INDEX "AuthRateLimit_expiresAt_idx" ON "sandbox"."AuthRateLimit" ("expiresAt");

DO $grant_runtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paysplit_sandbox_runtime') THEN
    GRANT USAGE ON SCHEMA "sandbox" TO paysplit_sandbox_runtime;
    GRANT SELECT, INSERT, UPDATE ON "sandbox"."Customer", "sandbox"."CustomerSession" TO paysplit_sandbox_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "sandbox"."AuthRateLimit" TO paysplit_sandbox_runtime;
  END IF;
END
$grant_runtime$;
