import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { checkDraft, draftFingerprint, markDuplicates } from "@/lib/investments/drafts";

// read-pdf is server-only; in tests it runs in Node directly
vi.mock("server-only", () => ({}));
const { readPdf } = await import("./read-pdf");
const { parseStatement } = await import("./statements");

const today = "2026-11-23";
const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./__fixtures__/${name}.pdf`, import.meta.url)));

async function parse(name: string) {
  const read = await readPdf(fixture(name));
  if (!read.ok) throw new Error(read.reason);
  const result = parseStatement(read.lines, today);
  if (!result) throw new Error("not recognised");
  return result;
}

describe("CAS statement", () => {
  it("reads every scheme's transactions, folio, ISIN and closing NAV", async () => {
    const r = await parse("cas-statement");
    expect(r.format).toBe("cas");
    expect(r.statementDate).toBe("2025-09-30");
    expect(r.drafts).toHaveLength(4);

    const [sip1, sip2, utiBuy, utiSell] = r.drafts;
    expect(sip1).toMatchObject({
      assetType: "mutual_fund",
      name: "Parag Parikh Flexi Cap Fund - Direct Plan Growth",
      isin: "INF879O01027",
      folio: "12345678/90",
      kind: "buy",
      tradeDate: "2022-11-15",
      quantity: 801.282,
      price: 62.4,
      amount: 50000,
      fees: 2.5, // stamp duty on the same day
      currentPrice: 84.1,
      priceAsOf: "2025-09-30",
    });
    expect(sip2).toMatchObject({ tradeDate: "2022-12-15", quantity: 649.038, amount: 40500 });
    expect(utiBuy).toMatchObject({
      name: "UTI Nifty 50 Index Fund - Direct Plan - Growth",
      folio: "5544332/11",
      kind: "buy",
      quantity: 610.8,
    });
    expect(utiSell).toMatchObject({
      kind: "sell",
      quantity: 100,
      price: 156,
      amount: 15600,
      currentPrice: 162.3,
    });
  });

  it("warns that units held before the statement period have no purchases in it", async () => {
    const r = await parse("cas-statement");
    expect(
      r.warnings.some(
        (w) => w.includes("UTI Nifty 50") && w.includes("100.000 units were already held"),
      ),
    ).toBe(true);
    expect(r.warnings.some((w) => w.includes("Parag Parikh"))).toBe(false);
  });

  it("produces drafts with nothing missing", async () => {
    const r = await parse("cas-statement");
    for (const d of r.drafts)
      expect(checkDraft(d, today).filter((i) => i.level !== "check")).toEqual([]);
  });
});

describe("broker holdings statement", () => {
  it("reads each holding with its average cost and last price", async () => {
    const r = await parse("broker-holdings");
    expect(r.format).toBe("broker-holdings");
    expect(r.statementDate).toBe("2025-09-30");
    expect(r.drafts.map((d) => [d.symbol, d.quantity, d.price, d.currentPrice])).toEqual([
      ["RELIANCE", 20, 2450, 2890],
      ["HDFCBANK", 30, 1520, 1710],
      ["NIFTYBEES", 150, 235, 268],
    ]);
    expect(r.drafts[0]).toMatchObject({
      name: "Reliance Industries",
      isin: "INE002A01018",
      assetType: "stock",
      priceAsOf: "2025-09-30",
    });
    expect(r.drafts[2].assetType).toBe("etf");
  });

  it("never invents purchase dates: they are missing until the user adds them", async () => {
    const r = await parse("broker-holdings");
    for (const d of r.drafts) {
      expect(d.tradeDate).toBeNull();
      expect(
        checkDraft(d, today).some((i) => i.field === "tradeDate" && i.level === "missing"),
      ).toBe(true);
    }
    expect(r.warnings[0]).toMatch(/not when you bought it/);
  });

  it("skips the totals row", async () => {
    const r = await parse("broker-holdings");
    expect(r.drafts.some((d) => /total/i.test(d.name ?? ""))).toBe(false);
  });
});

describe("broker tradebook", () => {
  it("reads buys and sells with dates, quantities and prices", async () => {
    const r = await parse("broker-tradebook");
    expect(r.format).toBe("broker-tradebook");
    expect(r.drafts.map((d) => [d.kind, d.symbol, d.tradeDate, d.quantity, d.price])).toEqual([
      ["buy", "TCS", "2024-01-08", 8, 3950],
      ["buy", "INFY", "2024-07-02", 25, 1680],
      ["buy", "INFY", "2024-07-02", 25, 1680],
      ["sell", "TCS", "2024-11-15", 3, 4100],
    ]);
    expect(r.drafts[0]).toMatchObject({
      name: "Tata Consultancy Services",
      amount: 31600,
      currentPrice: null,
    });
    expect(r.warnings[0]).toMatch(/current price/);
  });

  it("flags an identical second row, which stays importable with its own fingerprint", async () => {
    const r = await parse("broker-tradebook");
    const marked = await markDuplicates(r.drafts, new Set());
    expect(marked.map((d) => d.duplicate)).toEqual([null, null, "repeat", null]);
    expect(marked[2]).toMatchObject({ include: false, occurrence: 2 });
    expect(await draftFingerprint(marked[2])).not.toBe(await draftFingerprint(marked[1]));
  });

  it("flags rows that are already saved", async () => {
    const r = await parse("broker-tradebook");
    const first = await markDuplicates(r.drafts, new Set());
    const saved = new Set([await draftFingerprint(first[0]), await draftFingerprint(first[2])]);
    const again = await markDuplicates(r.drafts, saved);
    expect(again.map((d) => d.duplicate)).toEqual(["saved", null, "saved", null]);
  });
});

describe("unsupported input", () => {
  it("reports a scanned (image-only) PDF instead of guessing", async () => {
    expect(await readPdf(fixture("scanned-image-only"))).toEqual({ ok: false, reason: "no-text" });
  });

  it("reports a file that isn't a PDF", async () => {
    expect(await readPdf(new TextEncoder().encode("not a pdf"))).toEqual({
      ok: false,
      reason: "unreadable",
    });
  });

  it("returns null for a layout it doesn't know", () => {
    const lines = [
      {
        page: 1,
        y: 700,
        cells: [{ text: "Dear customer, thank you", x: 20, right: 200 }],
        text: "Dear customer, thank you",
      },
    ];
    expect(parseStatement(lines, today)).toBeNull();
  });
});
