import { describe, expect, it } from "vitest";
import { checkDraft } from "@/lib/investments/drafts";
import { readSentence, readSentences, splitSentences } from "./read-sentences";

const today = "2026-11-23";
const read = (s: string) => {
  const r = readSentence(s, today);
  if (!r.draft) throw new Error(`no draft for: ${s}`);
  return r.draft;
};
const missing = (s: string) =>
  checkDraft(read(s), today)
    .filter((i) => i.level === "missing")
    .map((i) => i.field);

describe("readSentence", () => {
  it("reads the example from the brief", () => {
    const d = read("I bought 10 Reliance shares at ₹1,450 each on 15 November 2026.");
    expect(d).toMatchObject({
      kind: "buy",
      assetType: "stock",
      name: "Reliance Industries",
      symbol: "RELIANCE",
      quantity: 10,
      price: 1450,
      amount: 14500,
      tradeDate: "2026-11-15",
    });
    // The symbol was filled in from a list, so it is flagged for checking
    expect(d.flags.map((f) => f.field)).toContain("symbol");
  });

  it("reads a sale with a relative date and no unit word", () => {
    const d = read("Sold 5 TCS at 3,900 yesterday");
    expect(d).toMatchObject({
      kind: "sell",
      name: "Tata Consultancy Services",
      quantity: 5,
      price: 3900,
      tradeDate: "2026-11-22",
    });
    expect(d.assetType).toBe("stock");
    expect(d.flags.map((f) => f.field)).toContain("assetType");
  });

  it("reads a total instead of a price, and works out the price", () => {
    const d = read("Bought 0.25 BTC for ₹15,00,000 on 3 March 2025");
    expect(d).toMatchObject({
      assetType: "crypto",
      name: "Bitcoin",
      symbol: "BTC",
      quantity: 0.25,
      amount: 1500000,
      price: 6000000,
      tradeDate: "2025-03-03",
    });
  });

  it("reads a fund purchase with NAV and a numeric date", () => {
    const d = read("Bought 100 units of UTI Nifty 50 Index Fund at NAV 152.3 on 1/8/2023");
    expect(d).toMatchObject({
      assetType: "mutual_fund",
      name: "UTI Nifty 50 Index Fund",
      quantity: 100,
      price: 152.3,
      amount: 15230,
      tradeDate: "2023-08-01",
    });
  });

  it("reads a fixed deposit in lakh with its interest rate", () => {
    const d = read("Put 1 lakh in an SBI fixed deposit at 7.1% on 1 April 2024");
    expect(d).toMatchObject({
      assetType: "fd",
      name: "SBI Fixed Deposit",
      quantity: 1,
      price: 100000,
      amount: 100000,
      interestRate: 7.1,
      tradeDate: "2024-04-01",
    });
  });

  it("reads gold in grams", () => {
    const d = read("5 grams of gold at 6,200 per gram on 12 Jan 2025");
    expect(d).toMatchObject({
      assetType: "gold",
      name: "Gold",
      quantity: 5,
      price: 6200,
      amount: 31000,
      tradeDate: "2025-01-12",
    });
  });

  it("reads a dividend", () => {
    const d = read("Received dividend of ₹450 from ITC on 10 Aug 2025");
    expect(d).toMatchObject({
      kind: "dividend",
      name: "ITC",
      amount: 450,
      tradeDate: "2025-08-10",
    });
    expect(d.quantity).toBeNull();
  });

  it("asks for the units of a SIP instead of inventing them", () => {
    const d = read("SIP of ₹5,000 in Parag Parikh Flexi Cap Fund on 5 Oct 2025");
    expect(d).toMatchObject({
      assetType: "mutual_fund",
      name: "Parag Parikh Flexi Cap Fund",
      amount: 5000,
      tradeDate: "2025-10-05",
    });
    expect(d.quantity).toBeNull();
    expect(missing("SIP of ₹5,000 in Parag Parikh Flexi Cap Fund on 5 Oct 2025")).toContain(
      "quantity",
    );
  });

  it("reads a bare amount after 'invested', and asks for the date", () => {
    const d = read("Invested 50000 in Nippon India Small Cap Fund");
    expect(d).toMatchObject({
      name: "Nippon India Small Cap Fund",
      amount: 50000,
      assetType: "mutual_fund",
    });
    expect(d.tradeDate).toBeNull();
    expect(missing("Invested 50000 in Nippon India Small Cap Fund")).toEqual(
      expect.arrayContaining(["tradeDate", "quantity"]),
    );
  });

  it("won't guess which bare number is the quantity and which the price", () => {
    const d = read("bought reliance 10 1450");
    expect(d.name).toBe("Reliance Industries");
    expect(d.quantity).toBeNull();
    expect(d.price).toBeNull();
    expect(d.flags.some((f) => f.message.includes("Couldn't tell"))).toBe(true);
  });

  it("leaves the type empty when nothing says what it is", () => {
    const d = read("Bought 20 Zomato at 250 on 2 Feb 2025");
    expect(d.name).toBe("Zomato");
    expect(d.assetType).toBeNull();
    expect(missing("Bought 20 Zomato at 250 on 2 Feb 2025")).toContain("assetType");
  });

  it("flags a date it can't read rather than guessing", () => {
    const d = read("Bought 10 Infosys shares at 1500 on 31/02/2025");
    expect(d.tradeDate).toBeNull();
    expect(d.flags.some((f) => f.field === "tradeDate")).toBe(true);
  });

  it("finds nothing in a sentence that isn't about an investment", () => {
    expect(readSentence("Hello there", today).draft).toBeNull();
  });
});

describe("readSentences", () => {
  it("splits on lines and full stops but not on Rs. or decimals", () => {
    expect(
      splitSentences(
        "Bought 2 ITC shares at Rs. 450.5 on 1 Jan 2025. Sold 1 TCS at 4000 today\nI also hold gold",
      ),
    ).toEqual([
      "Bought 2 ITC shares at Rs. 450.5 on 1 Jan 2025",
      "Sold 1 TCS at 4000 today",
      "I also hold gold",
    ]);
  });

  it("reads several investments at once", () => {
    const results = readSentences(
      "Bought 2 ITC shares at Rs. 450.5 on 1 Jan 2025. Sold 1 TCS at 4000 today",
      today,
    );
    expect(results.map((r) => r.draft?.price)).toEqual([450.5, 4000]);
  });
});
