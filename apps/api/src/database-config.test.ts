import { describe, expect, it } from "vitest";
import { sandboxDatabaseUrl, validateDatabaseTarget } from "./database-config.ts";

describe("database target guard", () => {
  it("accepts the exact local databases and a hosted assessment connection", () => {
    expect(() => validateDatabaseTarget("postgres://localhost/paysplit_dev", "development")).not.toThrow();
    expect(() => validateDatabaseTarget("postgres://127.0.0.1/paysplit_test", "test")).not.toThrow();
    expect(() => validateDatabaseTarget("postgres://[::1]/paysplit_shadow", "shadow")).not.toThrow();
    expect(() => validateDatabaseTarget("postgres://db.example.supabase.co/postgres", "assessment")).not.toThrow();
  });

  it("pins local runtime timestamps to UTC without passing startup options to Supabase", () => {
    const local = new URL(sandboxDatabaseUrl("postgres://localhost/paysplit_dev?options=-c%20statement_timeout%3D15000", "node-postgres"));
    const hosted = new URL(sandboxDatabaseUrl("postgres://db.example.supabase.co/postgres", "node-postgres"));
    expect(local.searchParams.get("options")).toBe("-c statement_timeout=15000 -c TimeZone=UTC");
    expect(hosted.searchParams.has("options")).toBe(false);
  });

  it("rejects test or shadow use against a hosted, wrong, or implicit target", () => {
    expect(() => validateDatabaseTarget("postgres://db.example.supabase.co/paysplit_test", "test")).toThrow();
    expect(() => validateDatabaseTarget("postgres://localhost/paysplit_dev", "shadow")).toThrow();
    expect(() => validateDatabaseTarget("postgres://localhost/paysplit_test?host=example.org", "test")).toThrow();
    expect(() => validateDatabaseTarget("postgres://localhost/paysplit_dev", undefined)).toThrow();
  });
});
