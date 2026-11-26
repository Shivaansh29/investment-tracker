import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AssetTypePill } from "@/components/holdings/asset-type-pill";
import {
  AddTransactionForm,
  DeleteInvestmentButton,
  DeleteTransactionButton,
  EditInvestmentForm,
} from "@/components/investments/investment-actions";
import { PageFrame, Panel } from "@/components/investments/page-frame";
import { requireUser } from "@/lib/auth";
import {
  formatDate,
  formatINR,
  formatINRWhole,
  formatSignedINR,
  formatSignedPercent,
} from "@/lib/format";
import { todayInIndia } from "@/lib/ingest/parse";
import type { TransactionRow } from "@/lib/investments/model";
import { buildPosition } from "@/lib/investments/positions";
import { getInvestment } from "@/lib/investments/queries";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Investment · Investment Tracker" };

const KIND_LABELS = { buy: "Bought", sell: "Sold", dividend: "Dividend" } as const;
const SOURCE_LABELS = {
  manual: "Added by hand",
  text: "From a description",
  statement: "From a statement",
} as const;

export default function InvestmentPage({ params }: PageProps<"/investments/[id]">) {
  return (
    <Suspense fallback={<main id="main" className="pt-[calc(var(--header-h)+2rem)]" aria-busy />}>
      <Investment params={params} />
    </Suspense>
  );
}

async function Investment({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser();
  const data = await getInvestment(id);
  if (!data) notFound();
  const { asset, transactions } = data;
  const today = todayInIndia();
  const p = buildPosition(asset, transactions);
  const gain = p.currentValue - p.costBasis;
  const gainPct = p.costBasis > 0 ? (gain / p.costBasis) * 100 : 0;
  const identifiers = [
    asset.symbol,
    asset.isin,
    asset.scheme_code && `Scheme ${asset.scheme_code}`,
    asset.folio && `Folio ${asset.folio}`,
  ].filter(Boolean);

  return (
    <PageFrame
      title={asset.name}
      description={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <AssetTypePill assetType={asset.asset_type} />
          {identifiers.length > 0 && <span>{identifiers.join(" · ")}</span>}
        </div>
      }
      actions={<DeleteInvestmentButton id={asset.id} name={asset.name} />}
    >
      <Panel>
        <dl className="grid grid-cols-2 gap-x-8 gap-y-6 tabular-nums lg:grid-cols-4">
          <Figure label={asset.asset_type === "fd" ? "Deposit" : "Units held"}>
            {asset.asset_type === "fd"
              ? formatINRWhole(p.costBasis)
              : p.quantity.toLocaleString("en-IN", { maximumFractionDigits: 8 })}
          </Figure>
          {asset.asset_type !== "fd" && (
            <Figure label="Average cost">{p.quantity > 0 ? formatINR(p.avgCost) : "—"}</Figure>
          )}
          <Figure label="Invested">{formatINRWhole(p.costBasis)}</Figure>
          <Figure
            label="Worth now"
            note={
              p.priceKnown
                ? `At ${formatINR(p.currentPrice ?? 0)}, ${formatDate(asset.price_as_of ?? "")}`
                : "No current price: shown at cost"
            }
          >
            {formatINRWhole(p.currentValue)}
          </Figure>
          <Figure
            label="Return"
            tone={p.priceKnown ? (gain >= 0 ? "text-gain" : "text-loss") : undefined}
          >
            {p.priceKnown && p.costBasis > 0
              ? `${formatSignedINR(gain)} (${formatSignedPercent(gainPct)})`
              : "—"}
          </Figure>
          {p.realisedGain !== 0 && (
            <Figure
              label="Realised from sales"
              tone={p.realisedGain >= 0 ? "text-gain" : "text-loss"}
            >
              {formatSignedINR(p.realisedGain)}
            </Figure>
          )}
          {p.dividends > 0 && (
            <Figure label="Dividends received">{formatINRWhole(p.dividends)}</Figure>
          )}
          {asset.interest_rate !== null && (
            <Figure label="Interest rate">{asset.interest_rate}% a year</Figure>
          )}
          {asset.maturity_date && (
            <Figure label="Matures on">{formatDate(asset.maturity_date)}</Figure>
          )}
        </dl>
        {p.oversold && (
          <p
            role="alert"
            className="border-destructive/40 bg-destructive/10 text-destructive mt-6 rounded-md border p-3 text-sm font-medium"
          >
            The sales here add up to more units than were bought. Check the transactions: a purchase
            may be missing.
          </p>
        )}
        {asset.notes && (
          <p className="text-muted-foreground border-line mt-6 border-t pt-4 text-sm whitespace-pre-line">
            {asset.notes}
          </p>
        )}
      </Panel>

      <Panel
        title="Transactions"
        description="Every buy, sale and dividend, oldest first. The figures above are worked out from these."
      >
        <TransactionList transactions={transactions} />
      </Panel>

      <Panel
        title="Add a transaction"
        description="Bought more, sold some, or received a dividend."
      >
        <AddTransactionForm assetId={asset.id} assetType={asset.asset_type} today={today} />
      </Panel>

      <Panel title="Details and current price">
        <EditInvestmentForm asset={asset} today={today} />
      </Panel>
    </PageFrame>
  );
}

function Figure({
  label,
  note,
  tone,
  children,
}: {
  label: string;
  note?: string;
  tone?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd
        className={cn(
          "type-condensed mt-1 text-2xl leading-none font-bold wrap-anywhere sm:text-3xl",
          tone,
        )}
      >
        {children}
      </dd>
      {note && <dd className="text-muted-foreground mt-1.5 text-xs">{note}</dd>}
    </div>
  );
}

function TransactionList({ transactions }: { transactions: TransactionRow[] }) {
  if (transactions.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">No transactions yet. Add the first one below.</p>
    );
  }
  return (
    <ul className="border-line divide-line divide-y border-y">
      {transactions.map((t) => {
        const summary =
          t.kind === "dividend"
            ? `Dividend of ${formatINRWhole(t.amount)} on ${formatDate(t.trade_date)}`
            : `${KIND_LABELS[t.kind]} ${t.quantity?.toLocaleString("en-IN", { maximumFractionDigits: 8 })} at ${formatINR(t.price ?? 0)} on ${formatDate(t.trade_date)}`;
        return (
          <li key={t.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-medium">
                <span
                  className={cn(
                    t.kind === "sell"
                      ? "text-loss"
                      : t.kind === "dividend"
                        ? "text-gain"
                        : undefined,
                  )}
                >
                  {KIND_LABELS[t.kind]}
                </span>{" "}
                <span className="tabular-nums">
                  {t.kind === "dividend"
                    ? formatINRWhole(t.amount)
                    : `${t.quantity?.toLocaleString("en-IN", { maximumFractionDigits: 8 })} × ${formatINR(t.price ?? 0)}`}
                </span>
              </p>
              <p className="text-muted-foreground text-sm tabular-nums">
                {formatDate(t.trade_date)}
                {t.kind !== "dividend" && ` · ${formatINRWhole(t.amount)}`}
                {t.fees > 0 && ` + ${formatINR(t.fees)} charges`} · {SOURCE_LABELS[t.source]}
              </p>
              {t.description && (
                <p className="text-muted-foreground truncate text-xs">{t.description}</p>
              )}
            </div>
            <DeleteTransactionButton id={t.id} summary={summary} />
          </li>
        );
      })}
    </ul>
  );
}
