import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function sandboxDatabaseUrl(source: string, client: "prisma-cli" | "node-postgres") {
  const url = URL.parse(source);
  if (!url || !/^postgres(?:ql)?:\/\//i.test(source)) {
    throw new Error("Expected a PostgreSQL connection URL. Paste only the URL without the variable name or quotation marks.");
  }
  if (client === "prisma-cli") url.searchParams.set("schema", "sandbox");
  if (url.hostname.endsWith(".pooler.supabase.com") || url.hostname.endsWith(".supabase.co")) {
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
