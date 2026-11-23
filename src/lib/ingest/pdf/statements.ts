import { emptyDraft, completeAmounts, type Draft } from "@/lib/investments/drafts";
import type { AssetType } from "@/lib/types";
import { KNOWN_INSTRUMENTS } from "../text/known-instruments";
import { parseIndianDate, parseIndianNumber } from "../parse";
import type { Cell, Line } from "./lines";

/**
 * Turns the lines of a statement PDF into drafts. Each parser recognises one family
 * of layouts and uses only what the statement prints; anything it doesn't contain
 * (a holdings statement has no purchase dates) is left empty for the review to ask
 * about. Unknown layouts are reported as unsupported, never guessed at.
 */
export type StatementFormat = "cas" | "broker-holdings" | "broker-tradebook";

export type StatementParse = {
  format: StatementFormat;
  label: string;
  /** The date the statement is as of (its period end, or "as on" date). */
  statementDate: string | null;
  drafts: Draft[];
  /** Things the user should know about the statement as a whole. */
  warnings: string[];
};

export const FORMAT_LABELS: Record<StatementFormat, string> = {
  cas: "Mutual fund consolidated account statement (CAMS / KFintech)",
  "broker-holdings": "Broker holdings statement",
  "broker-tradebook": "Broker transaction statement (tradebook)",
};

const DATE_DMY_TEXT = /\b(\d{1,2}-[A-Za-z]{3}-\d{4})\b/;
const ISIN = /\b([A-Z]{2}[A-Z0-9]{9}[0-9])\b/;

function num(text: string | undefined): number | null {
  return text === undefined ? null : parseIndianNumber(text);
}

/** Asset type for a demat holding, from its ISIN and name. */
function dematAssetType(name: string, isin: string | null): AssetType {
  if (/\b(gold|sgb)\b|goldbees/i.test(name)) return "gold";
  if (/\betf\b|bees\b/i.test(name) || isin?.startsWith("INF")) return "etf";
  return "stock";
}

/** A ticker's full name, when it's one of the well-known ones. */
function nameForSymbol(symbol: string): string {
  return KNOWN_INSTRUMENTS.find((k) => k.symbol === symbol.toUpperCase())?.name ?? symbol;
}

// ---------------------------------------------------------------------------------
// Mutual fund consolidated account statement (CAMS / KFintech, detailed version)
// ---------------------------------------------------------------------------------

function looksLikeCas(lines: Line[]): boolean {
  const text = lines.map((l) => l.text).join("\n");
  return (
    /consolidated account statement/i.test(text) ||
    (/folio no/i.test(text) && /ISIN\s*:/.test(text))
  );
}

type Scheme = {
  name: string;
  isin: string | null;
  assetType: AssetType;
  drafts: Draft[];
  opening: number;
};

function parseCas(lines: Line[], today: string): StatementParse {
  const drafts: Draft[] = [];
  const warnings: string[] = [];
  let statementDate: string | null = null;

  const period = lines
    .map((l) => l.text)
    .join(" ")
    .match(/(\d{1,2}-[A-Za-z]{3}-\d{4})\s+to\s+(\d{1,2}-[A-Za-z]{3}-\d{4})/i);
  if (period) statementDate = parseIndianDate(period[2], today);

  let folio: string | null = null;
  let scheme: Scheme | null = null;

  const closeScheme = (closingUnits: number | null) => {
    if (!scheme) return;
    if (closingUnits !== null) {
      const net = scheme.drafts.reduce(
        (n, d) =>
          n + (d.kind === "buy" ? (d.quantity ?? 0) : d.kind === "sell" ? -(d.quantity ?? 0) : 0),
        scheme.opening,
      );
      if (Math.abs(net - closingUnits) > 0.002) {
        warnings.push(
          `${scheme.name}: the transactions add up to ${net.toFixed(3)} units but the statement's closing balance is ${closingUnits.toFixed(3)}. Some transactions may not have been read; check them.`,
        );
      }
    }
    if (scheme.opening > 0) {
      warnings.push(
        `${scheme.name}: ${scheme.opening.toFixed(3)} units were already held when this statement starts, so their purchases aren't in it. Import an earlier statement or add those purchases yourself.`,
      );
    }
  };

  for (const line of lines) {
    const text = line.text;

    const folioMatch = text.match(
      /Folio No\s*:\s*([0-9A-Za-z][0-9A-Za-z /]*?)(?:\s{2,}|\s+(?:KYC|PAN)\b|$)/i,
    );
    if (folioMatch) {
      folio = folioMatch[1].replace(/\s+/g, "");
      continue;
    }

    const isinMatch = text.match(/ISIN\s*:\s*([A-Z0-9]{12})/);
    if (isinMatch) {
      closeScheme(null);
      const name = text
        .slice(0, text.search(/[-–]?\s*ISIN\s*:/))
        .replace(/^[A-Z0-9]{3,10}-(?=[A-Z])/, "")
        .replace(/\((?:non-)?demat\)/gi, "")
        .replace(/[\s\-–]+$/, "")
        .trim();
      scheme = {
        name,
        isin: isinMatch[1],
        assetType: /\betf\b/i.test(name) ? "etf" : "mutual_fund",
        drafts: [],
        opening: 0,
      };
      continue;
    }

    if (!scheme) continue;
    const current: Scheme = scheme;

    const opening = text.match(/Opening Unit Balance\s*:\s*([\d,.()]+)/i);
    if (opening) {
      current.opening = num(opening[1]) ?? 0;
      continue;
    }

    const closing = text.match(/Closing Unit Balance\s*:\s*([\d,.]+)/i);
    if (closing) {
      const nav = text.match(
        /NAV on\s+(\d{1,2}-[A-Za-z]{3}-\d{4})\s*:\s*(?:INR|Rs\.?)?\s*([\d,.]+)/i,
      );
      if (nav) {
        const priceAsOf = parseIndianDate(nav[1], today);
        const currentPrice = num(nav[2]);
        for (const d of current.drafts) Object.assign(d, { currentPrice, priceAsOf });
      }
      closeScheme(num(closing[1]));
      scheme = null;
      continue;
    }

    // A transaction row: a date, a description, then the numbers
    const first = line.cells[0]?.text ?? "";
    if (!DATE_DMY_TEXT.test(first) || line.cells.length < 3) continue;
    const tradeDate = parseIndianDate(first.match(DATE_DMY_TEXT)![1], today);
    const description = line.cells[1].text;
    const numbers = line.cells
      .slice(2)
      .map((c) => num(c.text))
      .filter((n): n is number => n !== null);

    // Stamp duty and taxes are charges on the purchase above them
    if (/stamp duty|\bstt\b|\btds\b|charges/i.test(description) && numbers.length >= 1) {
      const previous = current.drafts.at(-1);
      if (previous && previous.tradeDate === tradeDate) {
        previous.fees = Math.round((previous.fees + Math.abs(numbers[0])) * 100) / 100;
      }
      continue;
    }

    if (
      /dividend|idcw/i.test(description) &&
      /paid|payout/i.test(description) &&
      numbers.length === 1
    ) {
      const dividend = emptyDraft({
        assetType: current.assetType,
        name: current.name,
        isin: current.isin,
        folio,
        kind: "dividend",
        tradeDate,
        amount: Math.abs(numbers[0]),
        description,
      });
      current.drafts.push(dividend);
      drafts.push(dividend);
      continue;
    }

    if (numbers.length < 3) continue;
    const [amount, units, nav] = numbers;
    const isSale =
      units < 0 || amount < 0 || /redemption|switch[- ]?out|\bsell\b|withdrawal/i.test(description);
    const draft = completeAmounts(
      emptyDraft({
        assetType: current.assetType,
        name: current.name,
        isin: current.isin,
        folio,
        kind: isSale ? "sell" : "buy",
        tradeDate,
        quantity: Math.abs(units),
        price: Math.abs(nav),
        amount: Math.abs(amount),
        description,
      }),
    );
    current.drafts.push(draft);
    drafts.push(draft);
  }
  closeScheme(null);

  return { format: "cas", label: FORMAT_LABELS.cas, statementDate, drafts, warnings };
}

// ---------------------------------------------------------------------------------
// Tables: broker holdings and broker tradebooks
// ---------------------------------------------------------------------------------

type ColumnName = "name" | "isin" | "qty" | "avg" | "ltp" | "date" | "type" | "price";

const HEADER_WORDS: Record<ColumnName, RegExp> = {
  name: /^(instrument|symbol|scrip(?: name)?|stock(?: name)?|security(?: name)?|company(?: name)?|name|trading ?symbol)$/,
  isin: /^isin$/,
  qty: /^(qty\.?|quantity|units|holding(?: qty)?|qty available|net qty|shares)$/,
  avg: /^(avg\.? ?cost|avg\.? ?price|average (?:buy |cost )?price|average cost|buy avg\.?|avg\.? buy price|cost price)$/,
  ltp: /^(ltp|last price|last traded price|close|closing price|market price|cmp|current price|prev\.? close)$/,
  date: /^(date|trade date|order date|execution date)$/,
  type: /^(type|trade type|buy\/sell|side|action|transaction type)$/,
  price: /^(price|rate|trade price|traded price|net rate)$/,
};

/** The recognised columns, plus every header cell (so unused columns still claim their values). */
type Header = { line: number; columns: Partial<Record<ColumnName, Cell>>; cells: Cell[] };

function findHeader(lines: Line[], required: ColumnName[]): Header | null {
  for (let i = 0; i < lines.length; i++) {
    const columns: Partial<Record<ColumnName, Cell>> = {};
    for (const cell of lines[i].cells) {
      const label = cell.text.toLowerCase().replace(/\s+/g, " ").trim();
      for (const [col, pattern] of Object.entries(HEADER_WORDS) as [ColumnName, RegExp][]) {
        if (!columns[col] && pattern.test(label)) columns[col] = cell;
      }
    }
    if (required.every((c) => columns[c])) return { line: i, columns, cells: lines[i].cells };
  }
  return null;
}

/**
 * Each cell of a row, assigned to the header cell whose centre is nearest. Columns
 * the parser doesn't use (current value, P&L...) still take part, so their values
 * land in their own column and are dropped instead of joining a neighbour's.
 */
function rowValues(line: Line, header: Header): Partial<Record<ColumnName, string>> {
  const named = new Map<Cell, ColumnName>(
    (Object.entries(header.columns) as [ColumnName, Cell][]).map(([col, cell]) => [cell, col]),
  );
  const values: Partial<Record<ColumnName, string>> = {};
  for (const cell of line.cells) {
    const centre = (cell.x + cell.right) / 2;
    let nearest: Cell | null = null;
    let bestDistance = Infinity;
    for (const h of header.cells) {
      const distance = Math.abs((h.x + h.right) / 2 - centre);
      if (distance < bestDistance) {
        nearest = h;
        bestDistance = distance;
      }
    }
    const col = nearest ? named.get(nearest) : undefined;
    if (col) values[col] = values[col] ? `${values[col]} ${cell.text}` : cell.text;
  }
  return values;
}

function statementAsOn(lines: Line[], today: string): string | null {
  for (const line of lines.slice(0, 20)) {
    const m = line.text.match(/\bas (?:on|of)\s*:?\s*(\d{1,2}[-/.][A-Za-z0-9]{1,3}[-/.]\d{2,4})/i);
    if (m) return parseIndianDate(m[1], today);
  }
  return null;
}

function parseHoldings(lines: Line[], header: Header, today: string): StatementParse {
  const statementDate = statementAsOn(lines, today);
  const warnings = [
    "Holdings statements list what you hold, not when you bought it. Add the date you bought each one (or import a transaction statement instead).",
  ];
  if (!statementDate)
    warnings.push("The statement's date wasn't found, so add the date of the current prices.");
  const drafts: Draft[] = [];

  for (const line of lines.slice(header.line + 1)) {
    const v = rowValues(line, header);
    if (!v.name || /^(grand )?total/i.test(v.name)) continue;
    const quantity = num(v.qty);
    if (quantity === null || quantity <= 0) continue;
    const raw = v.name.trim();
    const isin = v.isin?.match(ISIN)?.[1] ?? null;
    const isTicker = /^[A-Z0-9&-]{2,20}$/.test(raw);
    const name = isTicker ? nameForSymbol(raw) : raw;
    const ltp = num(v.ltp);
    drafts.push(
      completeAmounts(
        emptyDraft({
          assetType: dematAssetType(`${raw} ${name}`, isin),
          name,
          symbol: isTicker ? raw : null,
          isin,
          kind: "buy",
          quantity,
          price: num(v.avg),
          currentPrice: ltp,
          priceAsOf: ltp !== null ? statementDate : null,
          description: statementDate ? `Holding as on ${statementDate}` : "Holding",
        }),
      ),
    );
  }
  return {
    format: "broker-holdings",
    label: FORMAT_LABELS["broker-holdings"],
    statementDate,
    drafts,
    warnings,
  };
}

function parseTradebook(lines: Line[], header: Header, today: string): StatementParse {
  const drafts: Draft[] = [];
  const warnings: string[] = [];
  let latest: string | null = null;

  for (const line of lines.slice(header.line + 1)) {
    const v = rowValues(line, header);
    const tradeDate = v.date ? parseIndianDate(v.date, today) : null;
    const type = v.type?.trim().toLowerCase();
    const kind =
      type === "b" || type === "buy" ? "buy" : type === "s" || type === "sell" ? "sell" : null;
    if (!tradeDate || !kind || !v.name) continue;
    const raw = v.name.trim();
    const isin = v.isin?.match(ISIN)?.[1] ?? null;
    const isTicker = /^[A-Z0-9&-]{2,20}$/.test(raw);
    const name = isTicker ? nameForSymbol(raw) : raw;
    if (!latest || tradeDate > latest) latest = tradeDate;
    drafts.push(
      completeAmounts(
        emptyDraft({
          assetType: dematAssetType(`${raw} ${name}`, isin),
          name,
          symbol: isTicker ? raw : null,
          isin,
          kind,
          tradeDate,
          quantity: num(v.qty),
          price: num(v.price),
          description: `${kind === "buy" ? "Bought" : "Sold"} on the exchange`,
        }),
      ),
    );
  }
  if (drafts.length > 0) {
    warnings.push(
      "Transaction statements don't include today's prices. Add a current price for each investment, or it will be shown at cost.",
    );
  }
  return {
    format: "broker-tradebook",
    label: FORMAT_LABELS["broker-tradebook"],
    statementDate: latest,
    drafts,
    warnings,
  };
}

/** The statement's format and its drafts, or null if no supported layout is recognised. */
export function parseStatement(lines: Line[], today: string): StatementParse | null {
  if (looksLikeCas(lines)) {
    const result = parseCas(lines, today);
    if (result.drafts.length > 0) return result;
  }
  const trades = findHeader(lines, ["date", "name", "type", "qty", "price"]);
  if (trades) {
    const result = parseTradebook(lines, trades, today);
    if (result.drafts.length > 0) return result;
  }
  const holdings = findHeader(lines, ["name", "qty", "avg"]);
  if (holdings) {
    const result = parseHoldings(lines, holdings, today);
    if (result.drafts.length > 0) return result;
  }
  return null;
}
