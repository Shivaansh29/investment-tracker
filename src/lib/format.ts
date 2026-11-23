const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const inrWhole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const inrCompact = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 2,
});

/** ₹12,34,567.89 (Indian digit grouping). */
export function formatINR(value: number): string {
  return inr.format(value);
}

/** ₹12,34,568, for large headline figures. */
export function formatINRWhole(value: number): string {
  return inrWhole.format(value);
}

/** ₹12.35L / ₹1.23Cr, for legends and other tight spaces. */
export function formatINRCompact(value: number): string {
  return inrCompact.format(value);
}

const AXIS_UNITS = [
  [1e7, "Cr"],
  [1e5, "L"],
  [1e3, "K"],
] as const;

/**
 * Chart axis tick that uses one unit for the whole axis, chosen from the axis's
 * largest value, so ticks never mix units (₹0, ₹0.8L, ₹1.6L, not ₹80K, ₹1.6L).
 */
export function formatINRAxisTick(value: number, axisMax: number): string {
  if (value === 0) return "₹0";
  const [divisor, suffix] = AXIS_UNITS.find(([size]) => axisMax >= size) ?? [1, ""];
  return `₹${Number((value / divisor).toFixed(2))}${suffix}`;
}

/** Signed amount, e.g. +₹1,250 or −₹980. */
export function formatSignedINR(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return sign + inrWhole.format(Math.abs(value));
}

/** Signed percentage, e.g. +12.34% or −4.10%. */
export function formatSignedPercent(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(2)}%`;
}

/** Plain percentage, e.g. 23.4%. */
export function formatPercent(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}

const shortDate = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  // An ISO date has no time zone. Reading and printing it in UTC means the
  // day never shifts, wherever the server or the visitor's browser is.
  timeZone: "UTC",
});

/** 12 Jun 2023, from an ISO date such as "2023-06-12". */
export function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  // A value that is not a date is shown as it came, rather than crashing the page
  if (Number.isNaN(date.getTime())) return isoDate;
  return shortDate.format(date);
}

/**
 * How long something has been held: "2 years 3 months", "1 year", "5 months".
 * The short form ("2y 3m") is for table cells.
 */
export function formatHoldingPeriod(
  period: { years: number; months: number },
  style: "long" | "short" = "long",
): string {
  const { years, months } = period;
  if (style === "short") {
    if (years === 0 && months === 0) return "<1m";
    return [years && `${years}y`, months && `${months}m`].filter(Boolean).join(" ");
  }
  if (years === 0 && months === 0) return "under a month";
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return [years && plural(years, "year"), months && plural(months, "month")]
    .filter(Boolean)
    .join(" ");
}
