import { describe, expect, it } from "vitest";
import {
  formatHoldingPeriod,
  formatDate,
  formatINR,
  formatINRAxisTick,
  formatINRCompact,
  formatPercent,
  formatSignedINR,
  formatSignedPercent,
} from "./format";

describe("INR formatting", () => {
  it("uses Indian digit grouping", () => {
    expect(formatINR(1234567.89)).toBe("₹12,34,567.89");
  });

  it("compacts to lakh and crore", () => {
    expect(formatINRCompact(250000)).toBe("₹2.5L");
    expect(formatINRCompact(12300000)).toBe("₹1.23Cr");
  });

  it("keeps one unit across a chart axis", () => {
    expect(formatINRAxisTick(0, 320000)).toBe("₹0");
    expect(formatINRAxisTick(80000, 320000)).toBe("₹0.8L");
    expect(formatINRAxisTick(160000, 320000)).toBe("₹1.6L");
    expect(formatINRAxisTick(25000000, 30000000)).toBe("₹2.5Cr");
    expect(formatINRAxisTick(5000, 20000)).toBe("₹5K");
  });

  it("signs gains and losses", () => {
    expect(formatSignedINR(1250)).toBe("+₹1,250");
    expect(formatSignedINR(-980)).toBe("−₹980");
    expect(formatSignedINR(0)).toBe("₹0");
  });
});

describe("percent formatting", () => {
  it("signs percentages", () => {
    expect(formatSignedPercent(12.345)).toBe("+12.35%");
    expect(formatSignedPercent(-4.1)).toBe("−4.10%");
  });

  it("formats plain percentages", () => {
    expect(formatPercent(23.456)).toBe("23.5%");
  });
});

describe("date formatting", () => {
  it("writes an ISO date as day, short month and year", () => {
    expect(formatDate("2023-06-12")).toBe("12 Jun 2023");
    expect(formatDate("2024-01-08")).toBe("8 Jan 2024");
  });

  it("keeps the same day at the edges of a year", () => {
    // Formatting in UTC means these never slip into the neighbouring day
    expect(formatDate("2022-12-31")).toBe("31 Dec 2022");
    expect(formatDate("2024-01-01")).toBe("1 Jan 2024");
  });

  it("returns text that is not a date unchanged", () => {
    expect(formatDate("not a date")).toBe("not a date");
  });
});

describe("holding period formatting", () => {
  const period = (years: number, months: number) => ({ years, months, days: 0 });

  it("spells out years and months, in the singular where needed", () => {
    expect(formatHoldingPeriod(period(2, 3))).toBe("2 years 3 months");
    expect(formatHoldingPeriod(period(1, 1))).toBe("1 year 1 month");
    expect(formatHoldingPeriod(period(1, 0))).toBe("1 year");
    expect(formatHoldingPeriod(period(0, 5))).toBe("5 months");
    expect(formatHoldingPeriod(period(0, 0))).toBe("under a month");
  });

  it("has a short form for tables", () => {
    expect(formatHoldingPeriod(period(2, 3), "short")).toBe("2y 3m");
    expect(formatHoldingPeriod(period(1, 0), "short")).toBe("1y");
    expect(formatHoldingPeriod(period(0, 5), "short")).toBe("5m");
    expect(formatHoldingPeriod(period(0, 0), "short")).toBe("<1m");
  });
});
