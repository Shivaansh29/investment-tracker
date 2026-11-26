import type { CashFlow } from "@/lib/returns";
import type { Holding } from "@/lib/types";
import type { AssetRow, TransactionRow } from "./model";

/**
 * A position: what an asset's transactions add up to, by the average-cost method
 * (the method Indian tax rules and most brokers use for shares and fund units).
 *
 * - A buy adds its units, and its amount plus fees to the cost.
 * - A sell removes units at the current average cost; the difference between what
 *   the sale brought in (after fees) and that cost is the realised gain.
 * - A dividend is income; it doesn't change units or cost.
 *
 * Nothing here makes up a price: with no saved price, `currentPrice` is null and
 * the position is valued at cost, with `priceKnown` false so the UI can say so.
 */
export type Position = {
  asset: AssetRow;
  /** Units held now. */
  quantity: number;
  /** What the units held now cost, fees included. */
  costBasis: number;
  /** costBasis / quantity, or 0 with nothing held. */
  avgCost: number;
  currentPrice: number | null;
  priceKnown: boolean;
  /** quantity × price, or the cost basis when the price is unknown. */
  currentValue: number;
  /** Date the units held now started being bought (after the last time it was sold out). */
  firstBuyDate: string | null;
  realisedGain: number;
  dividends: number;
  /** A sell was for more units than were held at the time. */
  oversold: boolean;
  /** Everything has been sold. */
  closed: boolean;
  /** Money in (negative) and out (positive), dated, for XIRR. Excludes today's value. */
  flows: CashFlow[];
};

const UNIT_EPSILON = 1e-8;
const round8 = (n: number) => Math.round(n * 1e8) / 1e8;

/** Buys before sells on the same day, then in the order they were added. */
function chronological(a: TransactionRow, b: TransactionRow) {
  if (a.trade_date !== b.trade_date) return a.trade_date < b.trade_date ? -1 : 1;
  const order = { buy: 0, dividend: 1, sell: 2 } as const;
  if (a.kind !== b.kind) return order[a.kind] - order[b.kind];
  return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
}

export function buildPosition(asset: AssetRow, transactions: TransactionRow[]): Position {
  let quantity = 0;
  let costBasis = 0;
  let realisedGain = 0;
  let dividends = 0;
  let oversold = false;
  let firstBuyDate: string | null = null;
  const flows: CashFlow[] = [];

  for (const t of [...transactions].sort(chronological)) {
    const fees = Number(t.fees) || 0;
    const amount = Number(t.amount);

    if (t.kind === "buy") {
      if (quantity < UNIT_EPSILON) firstBuyDate = t.trade_date;
      quantity = round8(quantity + Number(t.quantity));
      costBasis += amount + fees;
      flows.push({ date: t.trade_date, amount: -(amount + fees) });
    } else if (t.kind === "sell") {
      const wanted = Number(t.quantity);
      const sold = Math.min(wanted, quantity);
      if (wanted - quantity > UNIT_EPSILON) oversold = true;
      const avg = quantity > 0 ? costBasis / quantity : 0;
      // Only the part actually held counts towards the gain
      const proceeds = ((amount - fees) * sold) / (wanted || 1);
      realisedGain += proceeds - avg * sold;
      costBasis -= avg * sold;
      quantity = round8(quantity - sold);
      // Same share for the return: units bought before the records began have no
      // known cost, so their proceeds would count as pure profit
      flows.push({ date: t.trade_date, amount: proceeds });
      if (quantity < UNIT_EPSILON) {
        quantity = 0;
        costBasis = 0;
        firstBuyDate = null;
      }
    } else {
      dividends += amount;
      flows.push({ date: t.trade_date, amount });
    }
  }

  const priceKnown = asset.current_price !== null;
  const currentPrice = priceKnown ? Number(asset.current_price) : null;
  const avgCost = quantity > 0 ? costBasis / quantity : 0;

  return {
    asset,
    quantity,
    costBasis,
    avgCost,
    currentPrice,
    priceKnown,
    currentValue: currentPrice !== null ? quantity * currentPrice : costBasis,
    firstBuyDate,
    realisedGain,
    dividends,
    oversold,
    closed: quantity === 0,
    flows,
  };
}

/** Every asset's position, with transactions grouped by asset. */
export function buildPositions(assets: AssetRow[], transactions: TransactionRow[]): Position[] {
  const byAsset = new Map<string, TransactionRow[]>();
  for (const t of transactions) byAsset.set(t.asset_id, [...(byAsset.get(t.asset_id) ?? []), t]);
  return assets.map((a) => buildPosition(a, byAsset.get(a.id) ?? []));
}

/**
 * An open position in the shape the dashboard's existing maths use. With no saved
 * price, the current price is the average cost (so it shows at cost, flat).
 */
export function positionToHolding(p: Position): Holding {
  return {
    id: p.asset.id,
    assetType: p.asset.asset_type,
    name: p.asset.name,
    symbol: p.asset.symbol ?? p.asset.isin ?? p.asset.scheme_code,
    quantity: p.quantity,
    avgBuyPrice: p.avgCost,
    currentPrice: p.currentPrice ?? p.avgCost,
    buyDate: p.firstBuyDate ?? p.asset.created_at.slice(0, 10),
  };
}
