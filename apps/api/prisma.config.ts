import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { defineConfig } from "prisma/config";
import { sandboxDatabaseUrl } from "./src/database-config.ts";

if (existsSync("../../.env")) loadEnvFile("../../.env");
const migrationUrl = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: migrationUrl ? sandboxDatabaseUrl(migrationUrl, "prisma-cli") : undefined },
});
