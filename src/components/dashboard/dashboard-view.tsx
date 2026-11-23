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
import { annualisedReturn, withHoldingPeriod } from "@/lib/returns";
import type { AssetType, Holding } from "@/lib/types";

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
 */
export function DashboardView({ holdings, asOf }: { holdings: Holding[]; asOf: string }) {
  const summary = summarizePortfolio(holdings);
  const byType = breakdownByAssetType(holdings);
  const ranked = rankByReturn(holdings).map((h) => withHoldingPeriod(h, asOf));
  const metrics = holdings.map(getHoldingMetrics);
  // map() makes a new array, so sorting it leaves the caller's list in its own order
  const tableRows = metrics
    .map((h) => withHoldingPeriod(h, asOf))
    .sort((a, b) => b.currentValue - a.currentValue);

  const annualised = annualisedReturn(metrics, asOf);
  const annualisedByType = Object.fromEntries(
    byType.map((t) => [
      t.assetType,
      annualisedReturn(
        metrics.filter((h) => h.assetType === t.assetType),
        asOf,
      ),
    ]),
  ) as Partial<Record<AssetType, number | null>>;
  // ISO dates sort as text, so the smallest string is the earliest purchase
  const firstBuy = holdings.map((h) => h.buyDate).sort()[0];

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
          <InvestedOverTime holdings={metrics} asOf={asOf} currentValue={summary.currentValue} />
        </SectionCard>
      )}

      <SectionCard
        title="Returns by holding"
        description="Each bar runs from the price you paid to the current price, best first"
      >
        {/* growIn: the candles rise out of the buy-price line when scrolled into view */}
        <ReturnCandles holdings={ranked} interactive growIn className="h-96 sm:h-[26rem]" />
      </SectionCard>

      <SectionCard title="Holdings" description="Every holding, largest first">
        <HoldingsTable holdings={tableRows} summary={summary} asOf={asOf} />
      </SectionCard>
    </div>
  );
}
