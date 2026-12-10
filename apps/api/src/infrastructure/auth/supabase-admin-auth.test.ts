import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabaseAdminAuth } from "./supabase-admin-auth.ts";
import { supabaseAuthClient } from "./supabase-auth.ts";

vi.mock("./supabase-auth.ts", async (original) => ({ ...await original<typeof import("./supabase-auth.ts")>(), supabaseAuthClient: vi.fn() }));

const adapter = supabaseAdminAuth("https://sandbox.example.test", "fixture", "https://web.example.test/admin/auth/callback");
const proof = { access_token: "fixture-access", refresh_token: "fixture-refresh" };
const setSession = vi.fn().mockResolvedValue({ error: null });
const listFactors = vi.fn();
const unenroll = vi.fn().mockResolvedValue({ error: null });
const enroll = vi.fn().mockResolvedValue({ data: { id: "new", totp: { secret: "NEW_SETUP_KEY" } }, error: null });
const pending = { id: "pending", factor_type: "totp", status: "unverified" };
const verified = { id: "verified", factor_type: "totp", status: "verified" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(supabaseAuthClient).mockReturnValue({ setSession, mfa: { listFactors, unenroll, enroll } } as unknown as ReturnType<typeof supabaseAuthClient>);
});

describe("Supabase admin authenticator setup", () => {
  it("replaces an interrupted enrollment without touching other factor types", async () => {
    listFactors.mockResolvedValue({ data: { totp: [], all: [pending, { id: "phone", factor_type: "phone", status: "unverified" }] }, error: null });
    await expect(adapter.factor(proof, null)).resolves.toEqual({ id: "new", secret: "NEW_SETUP_KEY" });
    expect(unenroll).toHaveBeenCalledExactlyOnceWith({ factorId: pending.id });
    expect(enroll).toHaveBeenCalledAfter(unenroll);
  });

  it("reuses a verified authenticator and refuses to replace an expected missing one", async () => {
    listFactors.mockResolvedValue({ data: { totp: [verified], all: [pending, verified] }, error: null });
    await expect(adapter.factor(proof, null)).resolves.toEqual({ id: verified.id, secret: null });
    await expect(adapter.factor(proof, "missing")).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(unenroll).not.toHaveBeenCalled();
    expect(enroll).not.toHaveBeenCalled();
  });
});
