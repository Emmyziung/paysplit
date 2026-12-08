import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { interpretDiditDecision } from "./didit.ts";

function decision() {
  return {
    session_id: randomUUID(), workflow_id: randomUUID(), vendor_data: randomUUID(), environment: "sandbox",
    status: "Approved",
    id_verifications: [{ status: "Approved", issuing_state: "NGA", verification_method: "id_lookup",
      id_lookup: { source: "NIMC / NIBSS", outcome: "match" }, identifier: "synthetic-data-not-for-storage" }],
    liveness_checks: [{ status: "Approved" }],
  };
}

describe("Didit decision interpretation", () => {
  it("accepts a Nigerian lookup with both checks and keeps the method honest", () => {
    const result = interpretDiditDecision(decision(), "NG");
    expect(result.approvedMethod).toBe("nigerian_lookup");
    expect(JSON.stringify(result)).not.toContain("synthetic-data");
    const data = decision();
    Object.assign(data.id_verifications[0], { identifier_type: "BVN" });
    expect(interpretDiditDecision(data, "NG").approvedMethod).toBe("bvn");
  });

  it("requires both checks and the correct document country", () => {
    const data = decision();
    expect(interpretDiditDecision({ ...data, liveness_checks: [] }, "NG").approvedMethod).toBeNull();
    expect(interpretDiditDecision({ ...data, status: "In Review" }, "NG").approvedMethod).toBeNull();
    expect(interpretDiditDecision(data, "AR").approvedMethod).toBeNull();
    const passport = { status: "Approved", issuing_state: "ARG", document_type: "Passport" };
    expect(interpretDiditDecision({ ...data, id_verifications: [passport] }, "AR").approvedMethod).toBe("document");
    expect(interpretDiditDecision({ ...data, id_verifications: [passport] }, "US").approvedMethod).toBeNull();
    expect(() => interpretDiditDecision({ ...data, environment: "live" }, "NG")).toThrow();
  });
});
