import { describe, expect, it } from "vitest";
import { validateDatabaseTarget } from "./database-config.ts";

describe("database target guard", () => {
  it("accepts the exact local databases and a hosted assessment connection", () => {
    expect(() => validateDatabaseTarget("postgres://localhost/paysplit_dev", "development")).not.toThrow();
    expect(() => validateDatabaseTarget("postgres://127.0.0.1/paysplit_test", "test")).not.toThrow();
    expect(() => validateDatabaseTarget("postgres://[::1]/paysplit_shadow", "shadow")).not.toThrow();
    expect(() => validateDatabaseTarget("postgres://db.example.supabase.co/postgres", "assessment")).not.toThrow();
  });

  it("rejects test or shadow use against a hosted, wrong, or implicit target", () => {
    expect(() => validateDatabaseTarget("postgres://db.example.supabase.co/paysplit_test", "test")).toThrow();
    expect(() => validateDatabaseTarget("postgres://localhost/paysplit_dev", "shadow")).toThrow();
    expect(() => validateDatabaseTarget("postgres://localhost/paysplit_test?host=example.org", "test")).toThrow();
    expect(() => validateDatabaseTarget("postgres://localhost/paysplit_dev", undefined)).toThrow();
  });
});
