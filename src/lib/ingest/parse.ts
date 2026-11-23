/**
 * Reading numbers and dates the way they appear in Indian statements and in what
 * people type. Both return null when they can't be sure, never a guess.
 */

const MULTIPLIERS: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  l: 1e5,
  lac: 1e5,
  lacs: 1e5,
  lakh: 1e5,
  lakhs: 1e5,
  cr: 1e7,
  crore: 1e7,
  crores: 1e7,
};

/**
 * "₹1,00,000.50", "Rs. 1450", "INR 2,450", "1.5 lakh", "2 cr", "(1,234.00)" → a number.
 * Parentheses mean negative, as in statements. Returns null for anything else.
 */
export function parseIndianNumber(input: string): number | null {
  let text = input.trim().toLowerCase();
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  text = text
    .replace(/₹|\binr\b|\brs\.?/g, "")
    .replace(/\/-$/, "")
    .trim();
  if (text.startsWith("-")) {
    negative = !negative;
    text = text.slice(1).trim();
  }

  const match = text.match(/^(\d{1,3}(?:,\d{2,3})*(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)\s*([a-z]+)?$/);
  if (!match) return null;
  const [, digits, unit] = match;
  // Commas must follow Indian (1,00,000) or international (100,000) grouping
  if (
    digits.includes(",") &&
    !/^\d{1,3}(,\d{2})*,\d{3}(\.\d+)?$|^\d{1,3}(,\d{3})+(\.\d+)?$/.test(digits)
  ) {
    return null;
  }
  let value = Number(digits.replace(/,/g, ""));
  if (unit) {
    const multiplier = MULTIPLIERS[unit];
    if (!multiplier) return null;
    value *= multiplier;
  }
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function isoIfValid(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  // Rejects 31 Feb and friends: the date rolls over into the next month
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

function fullYear(text: string): number {
  const year = Number(text);
  return text.length === 2 ? 2000 + year : year;
}

/** Shift an ISO date by whole days. */
export function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Dates as written in India: day first. "15 November 2026", "15 Nov 26", "15-Nov-2026",
 * "15/11/2026", "15.11.2026", "2026-11-15", "Nov 15, 2026", "today", "yesterday".
 * `today` (an ISO date) anchors the relative words. Returns an ISO date or null.
 */
export function parseIndianDate(input: string, today: string): string | null {
  const text = input
    .trim()
    .toLowerCase()
    .replace(/(\d)(st|nd|rd|th)\b/g, "$1")
    .replace(/,/g, " ");
  if (text === "today") return today;
  if (text === "yesterday") return addDays(today, -1);

  let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return isoIfValid(Number(m[1]), Number(m[2]), Number(m[3]));

  m = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/);
  if (m) return isoIfValid(fullYear(m[3]), Number(m[2]), Number(m[1]));

  m = text.match(/^(\d{1,2})[\s/.-]+([a-z]+)[\s/.-]+(\d{4}|\d{2})$/);
  if (m && MONTHS[m[2]]) return isoIfValid(fullYear(m[3]), MONTHS[m[2]], Number(m[1]));

  m = text.match(/^([a-z]+)\s+(\d{1,2})\s+(\d{4})$/);
  if (m && MONTHS[m[1]]) return isoIfValid(Number(m[3]), MONTHS[m[1]], Number(m[2]));

  return null;
}

/** Today's date in India as YYYY-MM-DD; users are in IST, whatever the server's clock zone. */
export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}
