import { z } from "zod";
import { ASSET_TYPES, type AssetType } from "@/lib/types";
import { fingerprint, identityKey } from "./identity";
import type { RecordSource, TransactionKind } from "./model";

/**
 * A draft is one transaction plus the details of its asset, as read from a form,
 * a sentence or a statement line, before the user has confirmed it. Any field can
 * be missing; `checkDraft` lists what is missing, invalid or worth a second look.
 * All three ways of adding investments produce drafts and save them the same way.
 */
export type Draft = {
  /** Stable id for the review list. */
  key: string;
  /** Ticked in the review: only included drafts are saved. */
  include: boolean;
  assetType: AssetType | null;
  name: string | null;
  symbol: string | null;
  isin: string | null;
  schemeCode: string | null;
  folio: string | null;
  kind: TransactionKind;
  tradeDate: string | null;
  quantity: number | null;
  /** Price per unit. */
  price: number | null;
  /** Total paid or received, before fees. */
  amount: number | null;
  fees: number;
  /** Latest price per unit, and its date. */
  currentPrice: number | null;
  priceAsOf: string | null;
  interestRate: number | null;
  maturityDate: string | null;
  notes: string | null;
  /** Statement narration or the sentence it came from. */
  description: string | null;
  /** Things the reader couldn't be sure of; the review asks about them. */
  flags: DraftFlag[];
  /** Set when the same transaction is already saved or appears twice in this import. */
  duplicate: "saved" | "repeat" | null;
  /**
   * 1 for the first of several identical rows in one import, 2 for the second...
   * Two identical fills on the same day can be two real trades, so each gets its
   * own fingerprint; re-importing the same rows gives the same numbers again.
   */
  occurrence: number;
};

export type DraftField =
  | "assetType"
  | "name"
  | "symbol"
  | "isin"
  | "kind"
  | "tradeDate"
  | "quantity"
  | "price"
  | "amount"
  | "currentPrice"
  | "priceAsOf"
  | "interestRate"
  | "maturityDate"
  | "notes";

/** Something a reader guessed or wasn't sure of, e.g. "Asset type guessed from 'shares'". */
export type DraftFlag = { field: DraftField; message: string };

export type DraftIssue = {
  field: DraftField | "general";
  /** missing and invalid block saving; check is a warning */
  level: "missing" | "invalid" | "check";
  message: string;
};

let counter = 0;
export function newDraftKey(): string {
  counter += 1;
  return `d${Date.now().toString(36)}${counter}`;
}

export function emptyDraft(overrides: Partial<Draft> = {}): Draft {
  return {
    key: newDraftKey(),
    include: true,
    assetType: null,
    name: null,
    symbol: null,
    isin: null,
    schemeCode: null,
    folio: null,
    kind: "buy",
    tradeDate: null,
    quantity: null,
    price: null,
    amount: null,
    fees: 0,
    currentPrice: null,
    priceAsOf: null,
    interestRate: null,
    maturityDate: null,
    notes: null,
    description: null,
    flags: [],
    duplicate: null,
    occurrence: 1,
    ...overrides,
  };
}

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/**
 * Fills in the third of quantity, price and amount when the other two are known.
 * This is arithmetic on what was given, not a guess.
 */
export function completeAmounts(d: Draft): Draft {
  if (d.kind === "dividend") return d;
  const { quantity, price, amount } = d;
  if (quantity && price !== null && amount === null)
    return { ...d, amount: round(quantity * price, 2) };
  if (quantity && amount !== null && price === null)
    return { ...d, price: round(amount / quantity, 4) };
  if (price && amount !== null && quantity === null)
    return { ...d, quantity: round(amount / price, 8) };
  return d;
}

const MAX_MONEY = 1e13;
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

/** What stops a draft from being saved, and what deserves a second look. */
export function checkDraft(d: Draft, today: string): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const add = (field: DraftIssue["field"], level: DraftIssue["level"], message: string) =>
    issues.push({ field, level, message });

  if (!d.assetType) add("assetType", "missing", "Choose the type of investment.");
  if (!d.name?.trim()) add("name", "missing", "Add the investment's name.");
  else if (d.name.trim().length > 120)
    add("name", "invalid", "Keep the name under 120 characters.");
  if (d.symbol && d.symbol.length > 40)
    add("symbol", "invalid", "Keep the symbol under 40 characters.");
  if (d.isin && !ISIN.test(d.isin))
    add("isin", "invalid", "An ISIN is 12 characters, like INE002A01018.");

  if (!d.tradeDate) add("tradeDate", "missing", "Add the date of this transaction.");
  else if (d.tradeDate > today) add("tradeDate", "invalid", "The date can't be in the future.");
  else if (d.tradeDate < "1900-01-01") add("tradeDate", "invalid", "Check the date.");

  if (d.kind === "dividend") {
    if (d.amount === null) add("amount", "missing", "Add the dividend amount.");
    else if (d.amount <= 0 || d.amount > MAX_MONEY)
      add("amount", "invalid", "Enter an amount above ₹0.");
  } else {
    const units = d.assetType === "fd" ? "the amount deposited" : "the quantity";
    if (d.quantity === null) add("quantity", "missing", `Add ${units}.`);
    else if (d.quantity <= 0) add("quantity", "invalid", "The quantity must be more than 0.");
    else if (d.quantity > 1e12) add("quantity", "invalid", "That quantity is too large.");

    if (d.price === null && d.amount === null) {
      add("price", "missing", "Add the price per unit or the total amount.");
    } else {
      if (d.price !== null && (d.price < 0 || d.price > MAX_MONEY))
        add("price", "invalid", "Check the price.");
      if (d.amount !== null && (d.amount < 0 || d.amount > MAX_MONEY))
        add("amount", "invalid", "Check the amount.");
    }
    // Statements include charges, so allow 2% between units × price and the amount
    if (d.quantity && d.price !== null && d.amount !== null && d.amount > 0) {
      const expected = d.quantity * d.price;
      if (Math.abs(expected - d.amount) / d.amount > 0.02) {
        add("amount", "check", "The amount doesn't match quantity × price. Check all three.");
      }
    }
  }

  if (d.fees < 0 || d.fees > MAX_MONEY) add("general", "invalid", "Fees can't be negative.");
  if (d.currentPrice !== null && (d.currentPrice < 0 || d.currentPrice > MAX_MONEY)) {
    add("currentPrice", "invalid", "Check the current price.");
  }
  if (d.currentPrice !== null && !d.priceAsOf)
    add("priceAsOf", "missing", "Add the date of the current price.");
  if (d.priceAsOf && d.priceAsOf > today)
    add("priceAsOf", "invalid", "The price date can't be in the future.");
  if (d.kind === "buy" && d.currentPrice === null) {
    add("currentPrice", "check", "No current price: it will be shown at cost until you add one.");
  }
  if (d.interestRate !== null && (d.interestRate < 0 || d.interestRate > 100)) {
    add("interestRate", "invalid", "The interest rate should be between 0 and 100%.");
  }
  if (d.maturityDate && d.tradeDate && d.maturityDate < d.tradeDate) {
    add("maturityDate", "invalid", "The maturity date is before the deposit date.");
  }
  if ((d.notes?.length ?? 0) > 1000) add("notes", "invalid", "Keep notes under 1,000 characters.");

  for (const flag of d.flags) add(flag.field, "check", flag.message);
  if (d.duplicate === "saved") add("general", "check", "Looks like this is already saved.");
  if (d.duplicate === "repeat") {
    add(
      "general",
      "check",
      "Same as another row in this import. If they're separate trades, tick both.",
    );
  }
  return issues;
}

export function isBlocking(issues: DraftIssue[]): boolean {
  return issues.some((i) => i.level === "missing" || i.level === "invalid");
}

// What reaches the server. Everything is re-checked there with checkDraft.
const nullableText = (max: number) => z.string().trim().max(max).nullable();
const nullableNumber = z.number().finite().nullable();
const isoDate = z.iso.date().nullable();

export const submittedDraftSchema = z.object({
  key: z.string().max(60),
  include: z.boolean(),
  assetType: z.enum(ASSET_TYPES).nullable(),
  name: nullableText(120),
  symbol: nullableText(40),
  isin: nullableText(12),
  schemeCode: nullableText(20),
  folio: nullableText(40),
  kind: z.enum(["buy", "sell", "dividend"]),
  tradeDate: isoDate,
  quantity: nullableNumber,
  price: nullableNumber,
  amount: nullableNumber,
  fees: z.number().finite(),
  currentPrice: nullableNumber,
  priceAsOf: isoDate,
  interestRate: nullableNumber,
  maturityDate: isoDate,
  notes: nullableText(1000),
  description: nullableText(200),
  flags: z.array(z.object({ field: z.string(), message: z.string().max(200) })).max(20),
  duplicate: z.enum(["saved", "repeat"]).nullable(),
  occurrence: z.number().int().min(1).max(1000),
});

export const submittedDraftsSchema = z.array(submittedDraftSchema).min(1).max(2000);

export type SaveItem = {
  asset: {
    asset_type: AssetType;
    name: string;
    symbol: string | null;
    isin: string | null;
    scheme_code: string | null;
    folio: string | null;
    identity_key: string;
    current_price: number | null;
    price_as_of: string | null;
    price_source: "manual" | "statement" | null;
    interest_rate: number | null;
    maturity_date: string | null;
    notes: string | null;
  };
  transactions: {
    kind: TransactionKind;
    trade_date: string;
    quantity: number | null;
    price: number | null;
    amount: number;
    fees: number;
    fingerprint: string;
    description: string | null;
    notes: string | null;
  }[];
};

export function draftIdentityKey(d: Draft): string {
  return identityKey({
    assetType: d.assetType ?? "other",
    name: d.name ?? "",
    symbol: d.symbol,
    isin: d.isin,
    schemeCode: d.schemeCode,
    folio: d.folio,
  });
}

/** The fingerprint of a (complete) draft's transaction. */
export function draftFingerprint(d: Draft): Promise<string> {
  const c = completeAmounts(d);
  return fingerprint({
    identityKey: draftIdentityKey(c),
    kind: c.kind,
    tradeDate: c.tradeDate ?? "",
    quantity: c.kind === "dividend" ? null : c.quantity,
    price: c.kind === "dividend" ? null : c.price,
    amount: c.amount ?? 0,
    occurrence: c.occurrence,
  });
}

/**
 * Groups valid, included drafts by asset into what save_investments expects. The
 * newest current price among an asset's drafts wins. Throws if a draft still has a
 * blocking issue: callers check first, this is the last line of defence.
 */
export async function toSaveItems(
  drafts: Draft[],
  today: string,
  source: RecordSource,
): Promise<SaveItem[]> {
  const items = new Map<string, SaveItem>();
  for (const raw of drafts.filter((d) => d.include)) {
    const d = completeAmounts(raw);
    if (isBlocking(checkDraft(d, today)))
      throw new Error("A draft still has missing or invalid values.");
    const key = draftIdentityKey(d);
    const item =
      items.get(key) ??
      ({
        asset: {
          asset_type: d.assetType!,
          name: d.name!.trim(),
          symbol: d.symbol?.trim().toUpperCase() || null,
          isin: d.isin?.trim().toUpperCase() || null,
          scheme_code: d.schemeCode?.trim() || null,
          folio: d.folio?.trim() || null,
          identity_key: key,
          current_price: null,
          price_as_of: null,
          price_source: null,
          interest_rate: d.interestRate,
          maturity_date: d.maturityDate,
          notes: d.notes?.trim() || null,
        },
        transactions: [],
      } satisfies SaveItem);

    if (
      d.currentPrice !== null &&
      d.priceAsOf &&
      (!item.asset.price_as_of || d.priceAsOf >= item.asset.price_as_of)
    ) {
      item.asset.current_price = d.currentPrice;
      item.asset.price_as_of = d.priceAsOf;
      item.asset.price_source = source === "statement" ? "statement" : "manual";
    }
    item.transactions.push({
      kind: d.kind,
      trade_date: d.tradeDate!,
      quantity: d.kind === "dividend" ? null : d.quantity,
      price: d.kind === "dividend" ? null : d.price,
      amount: d.amount!,
      fees: d.fees,
      fingerprint: await draftFingerprint(d),
      description: d.description?.slice(0, 200) || null,
      notes: null,
    });
    items.set(key, item);
  }
  return [...items.values()];
}

/**
 * Marks drafts whose transaction is already saved (its fingerprint is known) or
 * appears earlier in the same list, and unticks them so they aren't saved twice.
 */
export async function markDuplicates(
  drafts: Draft[],
  savedFingerprints: Set<string>,
): Promise<Draft[]> {
  const occurrences = new Map<string, number>();
  const out: Draft[] = [];
  for (const d of drafts) {
    const complete = completeAmounts(d);
    const ready =
      complete.tradeDate && complete.amount !== null && complete.assetType && complete.name;
    if (!ready) {
      out.push({ ...d, duplicate: null, occurrence: 1 });
      continue;
    }
    // Rows that are identical apart from their position are numbered 1, 2, 3...
    const base = await draftFingerprint({ ...complete, occurrence: 1 });
    const occurrence = (occurrences.get(base) ?? 0) + 1;
    occurrences.set(base, occurrence);
    const fp = occurrence === 1 ? base : await draftFingerprint({ ...complete, occurrence });
    const duplicate = savedFingerprints.has(fp) ? "saved" : occurrence > 1 ? "repeat" : null;
    out.push({ ...d, occurrence, duplicate, include: duplicate ? false : d.include });
  }
  return out;
}
