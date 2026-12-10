import { describe, expect, it } from "vitest";
import { adminMfaInput, adminPasswordInput, adminPayInInput, adminTransactionQuery } from "./admin.ts";

const customerId = "624ccb62-bd07-43dd-abde-5c125c6b90e9";

describe("admin request contracts", () => {
  it("accepts exact positive kobo within the Paystack integer bound", () => {
    expect(adminPayInInput.parse({ customerId, amountMinor: "999999999999999" }).amountMinor).toBe("999999999999999");
    for (const amountMinor of ["0", "-1", "050", "10.01", "1000000000000000", 100]) {
      expect(adminPayInInput.safeParse({ customerId, amountMinor }).success).toBe(false);
    }
  });

  it("validates authenticator codes without dropping leading zeroes", () => {
    const request = { challenge: "a".repeat(43), code: "012345" };
    expect(adminMfaInput.parse(request).code).toBe("012345");
    expect(adminMfaInput.safeParse({ ...request, code: "12345" }).success).toBe(false);
    expect(adminPasswordInput.safeParse({ currentPassword: "TestOldPass1!", password: "TestNewPass1!",
      confirmPassword: "TestNewPass2!", code: request.code }).success).toBe(false);
  });

  it("rejects reversed date ranges", () => {
    expect(adminTransactionQuery.safeParse({ from: "2026-12-11", to: "2026-12-10" }).success).toBe(false);
    expect(adminTransactionQuery.parse({ from: "2026-12-10", to: "2026-12-10" }).limit).toBeGreaterThan(0);
  });
});
