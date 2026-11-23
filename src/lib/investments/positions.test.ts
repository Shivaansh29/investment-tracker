import { describe, expect, it } from "vitest";
import { fingerprint, fingerprintText, identityKey, normaliseName } from "./identity";
import type { AssetRow, TransactionRow } from "./model";
import { buildPosition, buildPositions, positionToHolding } from "./positions";

function asset(overrides: Partial<AssetRow> = {}): AssetRow {
  return {
    id: "a1",
    asset_type: "stock",
    name: "Reliance Industries",
    symbol: "RELIANCE",
    isin: null,
    scheme_code: null,
    folio: null,
    identity_key: "stock:symbol:RELIANCE",
    current_price: 1500,
    price_as_of: "2026-11-20",
    price_source: "manual",
    interest_rate: null,
    maturity_date: null,
    notes: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

let seq = 0;
function tx(
  kind: TransactionRow["kind"],
  date: string,
  quantity: number | null,
  price: number | null,
  extra: Partial<TransactionRow> = {},
): TransactionRow {
  seq += 1;
  const amount = quantity !== null && price !== null ? quantity * price : 0;
  return {
    id: `t${seq}`,
    asset_id: "a1",
    kind,
    trade_date: date,
    quantity,
    price,
    amount,
    fees: 0,
    source: "manual",
    import_batch_id: null,
    fingerprint: null,
    description: null,
    notes: null,
    created_at: `2026-01-01T00:00:${String(seq).padStart(2, "0")}Z`,
    ...extra,
  };
}

describe("buildPosition", () => {
  it("averages the cost of several buys", () => {
    const p = buildPosition(asset(), [
      tx("buy", "2024-01-10", 10, 1000),
      tx("buy", "2024-06-10", 10, 1400),
    ]);
    expect(p.quantity).toBe(20);
    expect(p.costBasis).toBe(24000);
    expect(p.avgCost).toBe(1200);
    expect(p.currentValue).toBe(30000);
    expect(p.firstBuyDate).toBe("2024-01-10");
  });

  it("includes fees in the cost", () => {
    const p = buildPosition(asset(), [tx("buy", "2024-01-10", 10, 1000, { fees: 20 })]);
    expect(p.costBasis).toBe(10020);
    expect(p.avgCost).toBe(1002);
  });

  it("sells at average cost and books the realised gain", () => {
    const p = buildPosition(asset(), [
      tx("buy", "2024-01-10", 10, 1000),
      tx("buy", "2024-06-10", 10, 1400),
      tx("sell", "2025-01-10", 5, 1600), // avg 1200 → gain (1600-1200) × 5 = 2000
    ]);
    expect(p.quantity).toBe(15);
    expect(p.costBasis).toBe(18000);
    expect(p.avgCost).toBe(1200);
    expect(p.realisedGain).toBe(2000);
    expect(p.oversold).toBe(false);
  });

  it("starts a new holding period after selling out", () => {
    const p = buildPosition(asset(), [
      tx("buy", "2023-01-10", 10, 1000),
      tx("sell", "2023-06-10", 10, 1100),
      tx("buy", "2024-02-01", 4, 1300),
    ]);
    expect(p.firstBuyDate).toBe("2024-02-01");
    expect(p.quantity).toBe(4);
    expect(p.avgCost).toBe(1300);
    expect(p.realisedGain).toBe(1000);
  });

  it("flags selling more than was held, and caps the sale", () => {
    const p = buildPosition(asset(), [
      tx("buy", "2024-01-10", 5, 1000),
      tx("sell", "2024-02-10", 8, 1100),
    ]);
    expect(p.oversold).toBe(true);
    expect(p.closed).toBe(true);
    expect(p.quantity).toBe(0);
    // Only the 5 units held count: (1100 - 1000) × 5
    expect(p.realisedGain).toBeCloseTo(500, 6);
    // And only their share of the proceeds counts as money out: 1100 × 5
    expect(p.flows[1].amount).toBeCloseTo(5500, 6);
  });

  it("keeps fractional units exact enough for mutual funds", () => {
    const p = buildPosition(asset(), [
      tx("buy", "2024-01-10", 0.1, 100),
      tx("buy", "2024-01-11", 0.2, 100),
    ]);
    expect(p.quantity).toBe(0.3);
  });

  it("counts dividends as income without changing units", () => {
    const p = buildPosition(asset(), [
      tx("buy", "2024-01-10", 10, 1000),
      tx("dividend", "2024-08-01", null, null, { amount: 90 }),
    ]);
    expect(p.quantity).toBe(10);
    expect(p.dividends).toBe(90);
    expect(p.flows).toEqual([
      { date: "2024-01-10", amount: -10000 },
      { date: "2024-08-01", amount: 90 },
    ]);
  });

  it("values at cost, and says so, when there is no price", () => {
    const p = buildPosition(asset({ current_price: null, price_as_of: null }), [
      tx("buy", "2024-01-10", 10, 1000),
    ]);
    expect(p.priceKnown).toBe(false);
    expect(p.currentValue).toBe(10000);
    expect(positionToHolding(p).currentPrice).toBe(1000);
  });

  it("orders same-day buys before sells", () => {
    const p = buildPosition(asset(), [
      tx("sell", "2024-01-10", 5, 1100),
      tx("buy", "2024-01-10", 5, 1000),
    ]);
    expect(p.oversold).toBe(false);
    expect(p.realisedGain).toBe(500);
  });
});

describe("buildPositions", () => {
  it("groups transactions by asset", () => {
    const b = asset({ id: "a2", name: "TCS", symbol: "TCS", identity_key: "stock:symbol:TCS" });
    const positions = buildPositions(
      [asset(), b],
      [tx("buy", "2024-01-10", 10, 1000), tx("buy", "2024-01-10", 3, 3000, { asset_id: "a2" })],
    );
    expect(positions.map((p) => p.quantity)).toEqual([10, 3]);
  });
});

describe("identity", () => {
  it("normalises names", () => {
    expect(normaliseName("  HDFC  Bank Ltd. ")).toBe("hdfc bank ltd");
  });

  it("prefers ISIN, then scheme code, then symbol, then name", () => {
    expect(
      identityKey({ assetType: "mutual_fund", name: "X", isin: "inf879o01027", folio: "123 / 45" }),
    ).toBe("isin:INF879O01027|folio:123/45");
    expect(identityKey({ assetType: "mutual_fund", name: "X", schemeCode: "122639" })).toBe(
      "scheme:122639",
    );
    expect(identityKey({ assetType: "stock", name: "Reliance", symbol: "reliance" })).toBe(
      "stock:symbol:RELIANCE",
    );
    expect(identityKey({ assetType: "fd", name: "SBI FD 7.1%" })).toBe("fd:name:sbi fd 7 1");
  });

  it("fingerprints transactions so 10 and 10.0 match", async () => {
    const base = {
      identityKey: "stock:symbol:RELIANCE",
      kind: "buy" as const,
      tradeDate: "2024-01-10",
      quantity: 10,
      price: 1450,
      amount: 14500,
    };
    expect(fingerprintText(base)).toBe(
      "stock:symbol:RELIANCE|buy|2024-01-10|10.00000000|1450.0000|14500.00",
    );
    const a = await fingerprint(base);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await fingerprint({ ...base, quantity: 10.0 })).toBe(a);
    expect(await fingerprint({ ...base, quantity: 11 })).not.toBe(a);
  });
});
