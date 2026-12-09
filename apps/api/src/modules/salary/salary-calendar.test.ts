import { describe, expect, it } from "vitest";
import { expectedDate, paymentMonth, priorMonthCutoff, salaryForecast, shiftMonth } from "./salary-calendar.ts";

describe("the Lagos salary calendar", () => {
  it("clamps shorter months and restores the requested day", () => {
    expect(expectedDate("2028-02", 31)).toBe("2028-02-29");
    expect(expectedDate("2027-02", 31)).toBe("2027-02-28");
    expect(expectedDate("2027-04", 31)).toBe("2027-04-30");
    expect(expectedDate("2027-05", 31)).toBe("2027-05-31");
  });

  it("uses the provider payment time in Lagos", () => {
    expect(paymentMonth(new Date("2027-01-31T22:59:59Z"))).toBe("2027-01");
    expect(paymentMonth(new Date("2027-01-31T23:00:00Z"))).toBe("2027-02");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });

  it("closes the choice at midnight on the expected day", () => {
    const paidAt = new Date("2027-02-03T10:00:00Z");
    const before = new Date("2027-02-25T22:59:59Z");
    const boundary = new Date("2027-02-25T23:00:00Z");
    expect(priorMonthCutoff("2027-02", 26, paidAt, before)).toEqual(boundary);
    expect(priorMonthCutoff("2027-02", 26, paidAt, boundary)).toBeNull();
    expect(priorMonthCutoff("2027-02", null, paidAt, before)).toBeNull();
  });

  it("shows the prior missed salary before payday and the current one on payday", () => {
    const before = new Date("2027-02-08T10:00:00Z");
    const due = new Date("2027-02-25T23:00:00Z");
    expect(salaryForecast(before, 26, new Set())).toEqual({ nextExpectedDate: "2027-02-26", awaitingDate: "2027-01-26" });
    expect(salaryForecast(due, 26, new Set())).toEqual({ nextExpectedDate: "2027-02-26", awaitingDate: "2027-02-26" });
    expect(salaryForecast(due, 26, new Set(["2027-02"]))).toEqual({ nextExpectedDate: "2027-03-26", awaitingDate: null });
  });
});
