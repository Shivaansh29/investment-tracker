import type { HoldingMetrics } from "./portfolio";

/**
 * Returns over time: how long each holding has been held, and the yearly rate
 * that turns what was paid into what it is worth now.
 *
 * Every function takes the "as of" date explicitly instead of reading the
 * clock. The figures then match the date the prices belong to, stay the same
 * on every visit, and can be prerendered.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_PER_YEAR = 365;

/** ISO date ("2024-03-15") to a UTC timestamp, so time zones never shift the day. */
function utc(isoDate: string): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

/** Whole calendar days from one ISO date to another. */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((utc(toIso) - utc(fromIso)) / DAY_MS);
}

export type HoldingPeriod = {
  /** Whole years held. */
  years: number;
  /** Whole months held on top of the years, 0–11. */
  months: number;
  /** Total days held. */
  days: number;
};

/** How long a holding bought on `buyDate` has been held by `asOf`, in calendar terms. */
export function holdingPeriod(buyDate: string, asOf: string): HoldingPeriod {
  const [y1, m1, d1] = buyDate.split("-").map(Number);
  const [y2, m2, d2] = asOf.split("-").map(Number);
  // A month only counts once its day of the month has come round again
  let totalMonths = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  totalMonths = Math.max(0, totalMonths);
  return {
    years: Math.floor(totalMonths / 12),
    months: totalMonths % 12,
    days: Math.max(0, daysBetween(buyDate, asOf)),
  };
}

/**
 * Compound annual growth rate, as a percentage (10 means +10% a year).
 * Null under a year: annualising a few months' gain or loss makes it look far
 * bigger than it is, so like most Indian fund platforms we leave it out.
 */
export function cagr(invested: number, currentValue: number, days: number): number | null {
  if (invested <= 0 || currentValue < 0 || days < DAYS_PER_YEAR) return null;
  return (Math.pow(currentValue / invested, DAYS_PER_YEAR / days) - 1) * 100;
}

export type CashFlow = {
  /** ISO date of the payment. */
  date: string;
  /** Money put in is negative; money taken out (or the value today) is positive. */
  amount: number;
};

/**
 * XIRR: the single yearly rate at which every cash flow, compounded from its
 * own date, adds up to zero. It is the fair way to annualise a portfolio
 * bought in pieces over time. Returned as a percentage, or null when there is
 * no answer (no money in, or no money out).
 */
export function xirr(flows: CashFlow[]): number | null {
  if (!flows.some((f) => f.amount < 0) || !flows.some((f) => f.amount > 0)) return null;

  const start = Math.min(...flows.map((f) => utc(f.date)));
  const years = flows.map((f) => (utc(f.date) - start) / DAY_MS / DAYS_PER_YEAR);
  // Net value of all flows, discounted back to the first one, at yearly rate r
  const npv = (r: number) =>
    flows.reduce((sum, f, i) => sum + f.amount / Math.pow(1 + r, years[i]), 0);

  // With money going in first and coming out last, the net value falls as the
  // rate rises, so halving the interval homes in on the one rate that hits zero
  let low = -0.9999;
  let high = 100; // +10,000% a year: far beyond any real portfolio
  if (npv(low) * npv(high) > 0) return null;
  for (let i = 0; i < 200 && high - low > 1e-12; i++) {
    const mid = (low + high) / 2;
    if (npv(mid) > 0) low = mid;
    else high = mid;
  }
  return ((low + high) / 2) * 100;
}

type Position = Pick<HoldingMetrics, "buyDate" | "invested" | "currentValue">;

/**
 * The yearly return of a group of holdings (a portfolio, or one asset type):
 * each purchase is money in on its buy date, and their combined value today is
 * money out. Null when the group is empty or every purchase is under a year old.
 */
export function annualisedReturn(positions: Position[], asOf: string): number | null {
  if (positions.length === 0) return null;
  const oldest = Math.max(...positions.map((p) => daysBetween(p.buyDate, asOf)));
  if (oldest < DAYS_PER_YEAR) return null;

  const flows: CashFlow[] = positions.map((p) => ({ date: p.buyDate, amount: -p.invested }));
  flows.push({ date: asOf, amount: positions.reduce((sum, p) => sum + p.currentValue, 0) });
  return xirr(flows);
}

export type TimedHolding = HoldingMetrics & {
  held: HoldingPeriod;
  /** CAGR as a percentage, or null if held under a year. */
  annualisedPct: number | null;
  /** No current price: valued at cost, so it has no return to show. */
  unpriced?: boolean;
};

/** A holding's metrics plus how long it has been held and its yearly return. */
export function withHoldingPeriod(holding: HoldingMetrics, asOf: string): TimedHolding {
  const held = holdingPeriod(holding.buyDate, asOf);
  return {
    ...holding,
    held,
    annualisedPct: cagr(holding.invested, holding.currentValue, held.days),
  };
}

/**
 * Yearly return (XIRR) from real dated cash flows: money in negative, money out
 * positive, plus what it is all worth on `asOf`. Null when there is nothing to go on,
 * or when the oldest flow is under a year old (annualising exaggerates short spans).
 */
export function annualisedFromFlows(
  flows: CashFlow[],
  valueNow: number,
  asOf: string,
): number | null {
  if (flows.length === 0) return null;
  const oldest = Math.max(...flows.map((f) => daysBetween(f.date, asOf)));
  if (oldest < DAYS_PER_YEAR) return null;
  return xirr([...flows, { date: asOf, amount: valueNow }]);
}
