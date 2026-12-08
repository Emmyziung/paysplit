import { defineConfig } from "prisma/config";
import { sandboxDatabaseUrl, validateDatabaseTarget } from "./src/database-config.ts";

const { MIGRATION_DATABASE_URL: migrationUrl, PAY_SPLIT_DATABASE_TARGET: target, SHADOW_DATABASE_URL: shadowUrl } = process.env;
if (migrationUrl) validateDatabaseTarget(migrationUrl, target);
if (process.argv.includes("dev") && (target !== "development" || !shadowUrl)) {
  throw new Error("Use an explicit local development database and separate shadow database for prisma migrate dev.");
}
if (shadowUrl) {
  if (target !== "development") throw new Error("Configure a shadow database only for local development.");
  validateDatabaseTarget(shadowUrl, "shadow");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url: migrationUrl ? sandboxDatabaseUrl(migrationUrl, "prisma-cli") : undefined,
    shadowDatabaseUrl: shadowUrl ? sandboxDatabaseUrl(shadowUrl, "prisma-cli") : undefined,
  },
});
