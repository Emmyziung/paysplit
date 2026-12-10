import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const localDatabaseNames = {
  development: "paysplit_dev",
  test: "paysplit_test",
  shadow: "paysplit_shadow",
} as const;

function isSupabaseHost(host: string) {
  return host.endsWith(".pooler.supabase.com") || host.endsWith(".supabase.co");
}

export function validateDatabaseTarget(source: string, target: string | undefined) {
  const url = URL.parse(source);
  if (target === "assessment" && url && isSupabaseHost(url.hostname)) return;
  if (target === "development" || target === "test" || target === "shadow") {
    if (url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
        url.pathname === `/${localDatabaseNames[target]}` && !url.searchParams.has("host")) return;
  }
  throw new Error("Set PAY_SPLIT_DATABASE_TARGET to an explicit destination and use its matching PostgreSQL URL.");
}

export function sandboxDatabaseUrl(source: string, client: "prisma-cli" | "node-postgres") {
  const url = URL.parse(source);
  if (!url || !/^postgres(?:ql)?:\/\//i.test(source)) {
    throw new Error("Expected a PostgreSQL connection URL. Paste only the URL without the variable name or quotation marks.");
  }
  if (client === "prisma-cli") url.searchParams.set("schema", "sandbox");
  if (client === "node-postgres" && !isSupabaseHost(url.hostname)) {
    // Prisma normalizes timestamptz responses as UTC. Local PostgreSQL may inherit the host zone.
    url.searchParams.set("options", [url.searchParams.get("options"), "-c TimeZone=UTC"].filter(Boolean).join(" "));
  }
  if (isSupabaseHost(url.hostname)) {
    const certificate = process.env.DATABASE_CA_FILE
      ? resolve(process.env.DATABASE_CA_FILE)
      : fileURLToPath(new URL("../prisma/supabase-ca.crt", import.meta.url));
    if (client === "prisma-cli") {
      url.searchParams.set("sslmode", "require");
      url.searchParams.set("sslaccept", "strict");
      url.searchParams.set("sslcert", certificate);
    } else {
      url.searchParams.set("sslmode", "verify-full");
      url.searchParams.set("sslrootcert", certificate);
      url.searchParams.delete("uselibpqcompat");
    }
  }
  return url.href;
}
