import { describe, expect, it } from "vitest";
import {
  annualisedFromFlows,
  annualisedReturn,
  cagr,
  daysBetween,
  holdingPeriod,
  withHoldingPeriod,
  xirr,
} from "./returns";
import { getHoldingMetrics } from "./portfolio";
import { SAMPLE_HOLDINGS, SAMPLE_PRICES_AS_OF } from "./sample-data";

describe("daysBetween", () => {
  it("counts calendar days, including leap days", () => {
    expect(daysBetween("2024-01-01", "2025-01-01")).toBe(366);
    expect(daysBetween("2025-01-01", "2026-01-01")).toBe(365);
    expect(daysBetween("2024-03-15", "2024-03-15")).toBe(0);
  });
});

describe("holdingPeriod", () => {
  it("splits the time held into whole years and months", () => {
    expect(holdingPeriod("2023-06-12", "2026-11-23")).toMatchObject({ years: 3, months: 5 });
    expect(holdingPeriod("2024-01-08", "2026-01-08")).toMatchObject({ years: 2, months: 0 });
  });

  it("only counts a month once its day of the month is reached", () => {
    expect(holdingPeriod("2024-01-31", "2024-02-29")).toMatchObject({ years: 0, months: 0 });
    expect(holdingPeriod("2024-01-15", "2024-02-15")).toMatchObject({ years: 0, months: 1 });
  });

  it("reports the days as well", () => {
    expect(holdingPeriod("2025-01-01", "2026-01-01").days).toBe(365);
  });
});

describe("cagr", () => {
  it("is the yearly rate that compounds the amount put in into today's value", () => {
    // Doubling over two years is about 41.42% a year
    expect(cagr(1000, 2000, 730)).toBeCloseTo(41.421, 2);
    expect(cagr(100, 81, 730)).toBeCloseTo(-10, 6);
  });

  it("is not given for holdings under a year old, where annualising exaggerates", () => {
    expect(cagr(1000, 1100, 364)).toBeNull();
    expect(cagr(1000, 1100, 365)).toBeCloseTo(10, 6);
  });

  it("is not given when nothing was invested", () => {
    expect(cagr(0, 100, 800)).toBeNull();
  });
});

describe("xirr", () => {
  it("matches CAGR for a single purchase", () => {
    const rate = xirr([
      { date: "2023-01-01", amount: -1000 },
      { date: "2025-01-01", amount: 1210 },
    ]);
    // 731 days (2024 is a leap year), so a touch under 10%
    expect(rate).toBeCloseTo((Math.pow(1.21, 365 / 731) - 1) * 100, 4);
  });

  it("weights each purchase by how long it was invested", () => {
    // 1000 for two years and 1000 for one year, both at 10% a year: 1210 + 1100
    const rate = xirr([
      { date: "2023-01-01", amount: -1000 },
      { date: "2024-01-01", amount: -1000 },
      { date: "2025-01-01", amount: 2310 },
    ]);
    expect(rate).toBeCloseTo(10, 0);
  });

  it("finds losses too", () => {
    const rate = xirr([
      { date: "2023-01-01", amount: -1000 },
      { date: "2025-01-01", amount: 640 },
    ]);
    expect(rate).toBeLessThan(0);
    expect(rate).toBeCloseTo((Math.pow(0.64, 365 / 731) - 1) * 100, 4);
  });

  it("has no answer without both money in and money out", () => {
    expect(xirr([])).toBeNull();
    expect(xirr([{ date: "2023-01-01", amount: -1000 }])).toBeNull();
    expect(
      xirr([
        { date: "2023-01-01", amount: 1000 },
        { date: "2024-01-01", amount: 500 },
      ]),
    ).toBeNull();
  });
});

describe("annualisedReturn", () => {
  const position = (buyDate: string, invested: number, currentValue: number) => ({
    buyDate,
    invested,
    currentValue,
  });

  it("treats each purchase as money in and today's total value as money out", () => {
    const rate = annualisedReturn(
      [position("2023-01-01", 1000, 1210), position("2024-01-01", 1000, 1100)],
      "2025-01-01",
    );
    expect(rate).not.toBeNull();
    expect(rate!).toBeGreaterThan(9);
    expect(rate!).toBeLessThan(11);
  });

  it("is not given when every purchase is under a year old", () => {
    expect(annualisedReturn([position("2025-06-01", 1000, 1100)], "2026-01-01")).toBeNull();
  });

  it("is not given for an empty portfolio", () => {
    expect(annualisedReturn([], "2026-01-01")).toBeNull();
  });
});

describe("withHoldingPeriod", () => {
  it("adds the time held and the CAGR to a holding's metrics", () => {
    const h = withHoldingPeriod(
      getHoldingMetrics({
        id: "1",
        assetType: "stock",
        name: "Test",
        symbol: null,
        quantity: 10,
        avgBuyPrice: 100,
        currentPrice: 200,
        buyDate: "2024-01-01",
      }),
      "2026-01-01",
    );
    expect(h.held).toMatchObject({ years: 2, months: 0, days: 731 });
    expect(h.annualisedPct).toBeCloseTo((Math.pow(2, 365 / 731) - 1) * 100, 6);
  });
});

describe("sample portfolio", () => {
  it("has every holding held for over a year at the sample price date", () => {
    for (const h of SAMPLE_HOLDINGS) {
      expect(daysBetween(h.buyDate, SAMPLE_PRICES_AS_OF)).toBeGreaterThanOrEqual(365);
    }
  });

  it("annualises to a plausible single-digit yearly return", () => {
    const rate = annualisedReturn(SAMPLE_HOLDINGS.map(getHoldingMetrics), SAMPLE_PRICES_AS_OF);
    expect(rate).not.toBeNull();
    expect(rate!).toBeGreaterThan(0);
    expect(rate!).toBeLessThan(18.47); // less than the total return, which took years
  });
});

describe("annualisedFromFlows", () => {
  it("annualises real buys and sells against today's value", () => {
    // 1000 in, 500 back a year later, worth 660 a year after that: 10% a year
    const rate = annualisedFromFlows(
      [
        { date: "2023-01-01", amount: -1000 },
        { date: "2024-01-01", amount: 500 },
      ],
      660,
      "2025-01-01",
    );
    expect(rate).toBeCloseTo(10, 0);
  });

  it("is not given under a year, or with no flows", () => {
    expect(
      annualisedFromFlows([{ date: "2025-06-01", amount: -100 }], 110, "2026-01-01"),
    ).toBeNull();
    expect(annualisedFromFlows([], 110, "2026-01-01")).toBeNull();
  });
});
