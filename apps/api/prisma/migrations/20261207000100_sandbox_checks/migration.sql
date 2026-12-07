CREATE SCHEMA IF NOT EXISTS "sandbox";

CREATE TABLE "sandbox"."Check" (
  "key" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "Check_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "sandbox"."ProviderEvent" (
  "provider" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProviderEvent_pkey" PRIMARY KEY ("provider", "type", "reference")
);

CREATE TABLE "sandbox"."Session" (
  "digest" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Session_pkey" PRIMARY KEY ("digest")
);

REVOKE ALL ON SCHEMA "sandbox" FROM PUBLIC;
