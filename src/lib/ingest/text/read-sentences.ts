import { emptyDraft, completeAmounts, type Draft, type DraftFlag } from "@/lib/investments/drafts";
import type { AssetType } from "@/lib/types";
import { parseIndianDate, parseIndianNumber } from "../parse";
import { findKnownInstrument } from "./known-instruments";

/**
 * Reads investments described in plain English, one per sentence or line:
 *
 *   "I bought 10 Reliance shares at ₹1,450 each on 15 November 2026."
 *   "SIP of ₹5,000 in Parag Parikh Flexi Cap on 5 Oct 2025"
 *   "Sold 5 TCS at 3,900 yesterday"
 *   "Put 1 lakh in an SBI fixed deposit at 7.1% on 1 April 2024"
 *
 * It only fills in what the sentence states (plus quantity × price arithmetic). A
 * value it had to infer is flagged for checking; one it can't find is left empty so
 * the review asks for it. It runs entirely in the browser: no text is sent anywhere.
 */
export type SentenceResult = {
  sentence: string;
  /** Null when no investment could be recognised in the sentence. */
  draft: Draft | null;
  /** Why nothing was found, for sentences without a draft. */
  problem?: string;
};

const NUMBER = String.raw`(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d+)?`;
const MONEY = String.raw`(?:₹|rs\.?|inr)\s*${NUMBER}(?:\s*(?:k|lakh|lakhs|lac|lacs|l|cr|crore|crores)\b)?|${NUMBER}\s*(?:k|lakh|lakhs|lac|lacs|cr|crore|crores|rupees|rs)\b`;
const MONTH =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const DATE_PATTERNS = [
  String.raw`\b\d{1,2}(?:st|nd|rd|th)?[\s-]+(?:${MONTH})[\s,-]+\d{2,4}\b`,
  String.raw`\b(?:${MONTH})\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b`,
  String.raw`\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b`,
  String.raw`\b\d{4}-\d{2}-\d{2}\b`,
  String.raw`\b(?:today|yesterday)\b`,
];
const UNIT_WORDS = "shares?|stocks?|units?|grams?|gms?|g|coins?|tokens?|nos";

const TYPE_HINTS: [RegExp, AssetType, string][] = [
  [/\b(fixed deposit|fd|term deposit|recurring deposit)\b/, "fd", "fixed deposit"],
  [/\b(etf|bees)\b/, "etf", "ETF"],
  [/\b(sgb|sovereign gold|gold bond|digital gold|gold coin|gold)\b/, "gold", "gold"],
  [/\b(bitcoin|btc|ethereum|eth|crypto|usdt|solana|sol|doge)\b/, "crypto", "crypto"],
  [/\b(mutual fund|fund|sip|scheme|nav|elss|index fund)\b/, "mutual_fund", "fund"],
  [/\b(shares?|stocks?|equity|nse|bse)\b/, "stock", "shares"],
];

/** Splits text into sentences: new lines, semicolons, and full stops not inside numbers. */
export function splitSentences(text: string): string[] {
  return text
    .split(/\n|;|(?<!\b(?:[Rr]s|RS|[Nn]os?|INR|[Ll]td|[Cc]o|[Vv]s))\.(?=\s+[A-Z]|\s*$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function firstMatch(text: string, patterns: string[]): RegExpMatchArray | null {
  let best: RegExpMatchArray | null = null;
  for (const p of patterns) {
    const m = text.match(new RegExp(p, "i"));
    if (m && (best === null || (m.index ?? 0) < (best.index ?? 0))) best = m;
  }
  return best;
}

function titleCase(text: string): string {
  return text
    .split(/\s+/)
    .map((w) =>
      /^[a-z]{2,}$/.test(w) && !/^(of|and|in|the)$/.test(w) ? w[0].toUpperCase() + w.slice(1) : w,
    )
    .join(" ");
}

/** Words that sit around a name but aren't part of it. */
const FILLER =
  /\b(i|we|my|also|have|has|had|hold|just|bought|buy|purchased|purchase|acquired|invested|invest|added|sold|sell|redeemed|received|got|put|a|an|the|some|worth|of|in|into|for|from|at|on|each|per|shares?|stocks?|units?|sip|lumpsum|lump sum|amount|dividends?|nav|grams?|gms?)\b/gi;

/**
 * `fromWholeSentence`: the name is what's left of the sentence, so stray numbers in
 * it are leftovers rather than part of a name like "Nifty 50".
 */
function cleanName(raw: string, fromWholeSentence: boolean): string | null {
  let text = raw.replace(/[^\p{L}\p{N}&.\-' ]+/gu, " ").replace(FILLER, " ");
  if (fromWholeSentence) text = text.replace(/(^|\s)[\d.,]+(?=\s|$)/g, " ");
  text = text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.\-' ]+|[.\-' ]+$/g, "");
  return text.length >= 2 ? text : null;
}

export function readSentence(sentence: string, today: string): SentenceResult {
  const flags: DraftFlag[] = [];
  let rest = ` ${sentence} `;
  const lower = () => rest.toLowerCase();

  // What happened
  const kind: Draft["kind"] = /\b(sold|sell|redeemed|redeem|exited)\b/i.test(sentence)
    ? "sell"
    : /\bdividends?\b/i.test(sentence)
      ? "dividend"
      : "buy";

  // When: take the date out of the text so its numbers aren't read as amounts
  let tradeDate: string | null = null;
  const dateMatch = firstMatch(rest, DATE_PATTERNS);
  if (dateMatch) {
    tradeDate = parseIndianDate(dateMatch[0], today);
    if (!tradeDate)
      flags.push({ field: "tradeDate", message: `Couldn't read the date "${dateMatch[0]}".` });
    rest = rest.replace(dateMatch[0], " ");
  }

  // Interest rate (FDs): "at 7.1%"
  let interestRate: number | null = null;
  const rate = lower().match(/(\d+(?:\.\d+)?)\s*%/);
  if (rate) {
    interestRate = Number(rate[1]);
    rest = rest.replace(new RegExp(`${rate[1].replace(".", "\\.")}\\s*%`), " ");
  }

  // Current price: "now worth ₹1,600", "current price 1600"
  let currentPrice: number | null = null;
  const current = lower().match(
    new RegExp(
      String.raw`\b(?:current price|now (?:at|worth|trading at)|trading at|ltp)\s*(?:is|of)?\s*(${MONEY}|${NUMBER})`,
      "i",
    ),
  );
  if (current) {
    currentPrice = parseIndianNumber(current[1]);
    rest = rest.replace(new RegExp(current[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ");
  }

  // Price per unit: "at ₹1,450 each", "@ 1450", "₹1,450 per share"
  let price: number | null = null;
  const perUnit =
    lower().match(
      new RegExp(
        String.raw`(?:\bat|@)\s*(?:(?:a\s+)?(?:nav|price)(?:\s+of)?\s*)?(${MONEY}|${NUMBER})(?!\s*(?:${UNIT_WORDS}|%)\b)`,
        "i",
      ),
    ) ??
    lower().match(
      new RegExp(
        String.raw`(${MONEY}|${NUMBER})\s*(?:each|per\s+(?:share|unit|gram|coin)|\/\s*(?:share|unit|gram))`,
        "i",
      ),
    );
  if (perUnit) {
    price = parseIndianNumber(perUnit[1]);
    rest = rest.replace(new RegExp(perUnit[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ");
  }

  // Quantity: "10 shares", "10 Reliance shares", "0.25 BTC", "5 grams", "qty 10"
  let quantity: number | null = null;
  let nameFromQuantity: string | null = null;
  const qtyWithName = rest.match(
    new RegExp(String.raw`(${NUMBER})\s+(?:([\p{L}&.'\- ]{2,60}?)\s+)?(${UNIT_WORDS})\b`, "iu"),
  );
  const qtyCrypto = rest.match(
    new RegExp(String.raw`(${NUMBER})\s*(btc|eth|sol|usdt|doge)\b`, "i"),
  );
  const qtyLabel = rest.match(
    new RegExp(String.raw`\b(?:qty|quantity|units)\s*[:=]?\s*(${NUMBER})`, "i"),
  );
  const qtyAfterVerb = rest.match(
    new RegExp(
      String.raw`\b(?:bought|purchased|buy|sold|sell|acquired|added|redeemed)\s+(${NUMBER})\s+([\p{L}&.'\- ]{2,40}?)(?=\s+(?:at|@|for|on|worth)\b|\s*$)`,
      "iu",
    ),
  );
  if (qtyWithName && !/^(₹|rs|inr)/i.test(qtyWithName[0])) {
    quantity = parseIndianNumber(qtyWithName[1]);
    nameFromQuantity = qtyWithName[2] ?? null;
    rest = rest.replace(qtyWithName[0], ` ${qtyWithName[3]} `);
  } else if (qtyCrypto) {
    quantity = parseIndianNumber(qtyCrypto[1]);
    nameFromQuantity = qtyCrypto[2];
    rest = rest.replace(qtyCrypto[0], " ");
  } else if (qtyLabel) {
    quantity = parseIndianNumber(qtyLabel[1]);
    rest = rest.replace(qtyLabel[0], " ");
  } else if (qtyAfterVerb) {
    quantity = parseIndianNumber(qtyAfterVerb[1]);
    nameFromQuantity = qtyAfterVerb[2];
    rest = rest.replace(qtyAfterVerb[0], " ");
  }

  // Total: "for ₹14,500", "invested ₹50,000", "SIP of ₹5,000", "1 lakh"
  let amount: number | null = null;
  const total = rest.match(new RegExp(MONEY, "i"));
  const totalAfterWord = rest.match(
    new RegExp(
      String.raw`\b(?:invested|for|worth|total(?:\s+of)?|amount(?:\s+of)?|sip\s+of|lump\s*sum\s+of|of)\s+(${NUMBER})(?!\s*(?:${UNIT_WORDS})\b)`,
      "i",
    ),
  );
  if (total) {
    amount = parseIndianNumber(total[0]);
    rest = rest.replace(total[0], " ");
  } else if (totalAfterWord) {
    amount = parseIndianNumber(totalAfterWord[1]);
    rest = rest.replace(totalAfterWord[0], " ");
  }

  // Numbers left over that weren't explained: don't guess which is which
  const leftover = rest.match(new RegExp(String.raw`(?<![\p{L}])${NUMBER}(?![\p{L}])`, "gu")) ?? [];
  if (leftover.length > 0 && (quantity === null || (price === null && amount === null))) {
    flags.push({
      field: quantity === null ? "quantity" : "price",
      message: `Couldn't tell what ${leftover.slice(0, 2).join(" and ")} ${leftover.length > 1 ? "are" : "is"}: add the quantity and price.`,
    });
  }

  // Which investment: the words between the quantity and its unit, or what follows
  // "of", "in" or "into", or failing that what's left of the sentence
  let nameText = nameFromQuantity;
  let fromWholeSentence = false;
  if (!nameText) {
    const after = rest.match(
      /\b(?:shares? of|units? of|of|in|into|from)\s+([\p{L}\p{N}&.'\- ]{2,80})/iu,
    );
    nameText = after?.[1] ?? rest;
    fromWholeSentence = !after;
  }
  let name = nameText ? cleanName(nameText, fromWholeSentence) : null;

  // Asset type from keywords in the sentence
  let assetType: AssetType | null = null;
  for (const [pattern, type] of TYPE_HINTS) {
    if (pattern.test(sentence.toLowerCase())) {
      assetType = type;
      break;
    }
  }
  if (name && /^(units?|shares?|stocks?)$/i.test(name)) name = null;

  // A well-known instrument: full name and symbol, flagged for checking
  let symbol: string | null = null;
  const known = name ? findKnownInstrument(name) : undefined;
  if (known) {
    name = known.name;
    symbol = known.symbol;
    flags.push({
      field: "symbol",
      message: `Symbol ${known.symbol} filled in from the name. Check it.`,
    });
    if (!assetType) {
      assetType = known.assetType;
      flags.push({
        field: "assetType",
        message: "Type of investment worked out from the name. Check it.",
      });
    }
  } else if (name) {
    name = titleCase(name);
  }

  // A fixed deposit is one deposit: the amount is the principal
  if (assetType === "fd") {
    if (amount === null && price !== null) amount = price;
    quantity = 1;
    price = amount;
  }

  // Without a number, a known instrument or a word like "shares", it isn't about an investment
  if (quantity === null && price === null && amount === null && !known && !assetType) {
    return { sentence, draft: null, problem: "Couldn't find an investment in this sentence." };
  }

  const draft = completeAmounts(
    emptyDraft({
      assetType,
      name,
      symbol,
      kind,
      tradeDate,
      quantity: kind === "dividend" ? null : quantity,
      price: kind === "dividend" ? null : price,
      amount,
      interestRate: assetType === "fd" ? interestRate : null,
      currentPrice,
      priceAsOf: currentPrice !== null ? today : null,
      description: sentence.slice(0, 200),
      flags,
    }),
  );
  if (currentPrice !== null) {
    draft.flags.push({
      field: "priceAsOf",
      message: "Current price dated today. Change it if it's older.",
    });
  }
  return { sentence, draft };
}

/** Every sentence in `text`, read. */
export function readSentences(text: string, today: string): SentenceResult[] {
  return splitSentences(text).map((s) => readSentence(s, today));
}
