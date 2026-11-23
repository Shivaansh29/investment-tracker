import { AllocationStrip } from "@/components/charts/allocation-strip";
import { InvestedOverTime } from "@/components/charts/invested-over-time";
import { ReturnCandles } from "@/components/charts/return-candles";
import { SectionCard } from "@/components/dashboard/section-card";
import { PortfolioOverview } from "@/components/dashboard/summary-cards";
import { HoldingsTable } from "@/components/holdings/holdings-table";
import {
  breakdownByAssetType,
  getHoldingMetrics,
  rankByReturn,
  summarizePortfolio,
} from "@/lib/portfolio";
import {
  annualisedFromFlows,
  annualisedReturn,
  withHoldingPeriod,
  type CashFlow,
} from "@/lib/returns";
import type { AssetType, Holding } from "@/lib/types";

/** One purchase (positive) or sale (negative) for the money-put-in chart. */
export type Contribution = {
  id: string;
  name: string;
  assetType: AssetType;
  buyDate: string;
  invested: number;
};

/**
 * Everything on the dashboard below the page heading: the overview band, the
 * allocation bar, money put in over time, the return candles and the holdings table.
 *
 * It only takes a list of holdings and works every figure out from it with the
 * functions in lib/portfolio and lib/returns, so no number is typed in by hand.
 * `asOf` is the date the prices belong to: holding periods and yearly returns
 * are worked out to that date. The page decides where the holdings come from
 * (the sample portfolio today, the signed-in user's own holdings later) and
 * whether the visitor may see them at all.
 *
 * The allocation bar and the candles are the same components the landing page
 * uses, so the product looks and behaves the same before and after signing in.
 *
 * With a user's real data, `flows` holds each holding's dated buys and sells, so
 * yearly returns are true XIRRs over every transaction, and `contributions` lists
 * each purchase (and sale) for the money-put-in chart. Without them (the demo),
 * each holding counts as one purchase on its buy date.
 */
export function DashboardView({
  holdings,
  asOf,
  flows,
  contributions,
  linkToInvestments = false,
  unpricedIds = [],
}: {
  holdings: Holding[];
  asOf: string;
  flows?: Record<string, CashFlow[]>;
  contributions?: Contribution[];
  /** Real holdings have their own page; the details sheet links to it. */
  linkToInvestments?: boolean;
  /** Holdings with no current price: shown at cost, so they have no return to rank. */
  unpricedIds?: string[];
}) {
  const summary = summarizePortfolio(holdings);
  const byType = breakdownByAssetType(holdings);
  const metrics = holdings.map(getHoldingMetrics);
  const unpriced = new Set(unpricedIds);

  // Yearly return of a group of holdings: from real flows when there are some
  const annualisedOf = (group: typeof metrics) =>
    flows
      ? annualisedFromFlows(
          group.flatMap((h) => flows[h.id] ?? []),
          group.reduce((n, h) => n + h.currentValue, 0),
          asOf,
        )
      : annualisedReturn(group, asOf);
  const timed = (h: (typeof metrics)[number]) => {
    const t = withHoldingPeriod(h, asOf);
    if (unpriced.has(h.id)) return { ...t, annualisedPct: null, unpriced: true };
    return flows ? { ...t, annualisedPct: annualisedOf([h]) } : t;
  };

  // A holding shown at cost has no known return, so it isn't ranked or charted
  const ranked = rankByReturn(holdings)
    .filter((h) => !unpriced.has(h.id))
    .map(timed);
  // map() makes a new array, so sorting it leaves the caller's list in its own order
  const tableRows = metrics.map(timed).sort((a, b) => b.currentValue - a.currentValue);

  const annualised = annualisedOf(metrics);
  const annualisedByType = Object.fromEntries(
    byType.map((t) => [
      t.assetType,
      annualisedOf(metrics.filter((h) => h.assetType === t.assetType)),
    ]),
  ) as Partial<Record<AssetType, number | null>>;

  const steps: Contribution[] =
    contributions ??
    metrics.map((h) => ({
      id: h.id,
      name: h.name,
      assetType: h.assetType,
      buyDate: h.buyDate,
      invested: h.invested,
    }));
  // ISO dates sort as text, so the smallest string is the earliest purchase
  const firstBuy = steps.map((c) => c.buyDate).sort()[0];

  return (
    <div className="space-y-4 sm:space-y-6">
      <PortfolioOverview
        summary={summary}
        assetTypeCount={byType.length}
        best={ranked[0]}
        worst={ranked.at(-1)}
        annualisedPct={annualised}
        since={firstBuy}
      />

      <SectionCard
        title="Allocation"
        description="Share of current value in each asset type. Point at a type, or tap it, to see its numbers."
      >
        <AllocationStrip data={byType} variant="panel" annualised={annualisedByType} />
      </SectionCard>

      {holdings.length > 0 && (
        <SectionCard
          title="Money put in over time"
          description="Each step is a purchase, at the price paid. Point at a step, or tap it, to see what was bought."
        >
          <InvestedOverTime holdings={steps} asOf={asOf} currentValue={summary.currentValue} />
        </SectionCard>
      )}

      {ranked.length > 0 && (
        <SectionCard
          title="Returns by holding"
          description="Each bar runs from the price you paid to the current price, best first"
        >
          {/* growIn: the candles rise out of the buy-price line when scrolled into view */}
          <ReturnCandles holdings={ranked} interactive growIn className="h-96 sm:h-[26rem]" />
        </SectionCard>
      )}

      <SectionCard title="Holdings" description="Every holding, largest first">
        <HoldingsTable
          holdings={tableRows}
          summary={summary}
          asOf={asOf}
          detailsBase={linkToInvestments ? "/investments/" : undefined}
          flows={flows}
        />
      </SectionCard>
    </div>
  );
}
