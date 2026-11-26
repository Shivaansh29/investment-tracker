import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FileText, PencilLine, Plus, Type } from "lucide-react";
import { PageBackdrop } from "@/components/backdrop/page-backdrop";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { DashboardView, type Contribution } from "@/components/dashboard/dashboard-view";
import { PageTransition } from "@/components/page-transition";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { todayInIndia } from "@/lib/ingest/parse";
import { positionToHolding } from "@/lib/investments/positions";
import { getPortfolio, SetupNeededError } from "@/lib/investments/queries";

export const metadata: Metadata = { title: "Dashboard · Investment Tracker" };

export default function DashboardPage() {
  return (
    <>
      {/* Outside PageTransition: its entrance moves the page, and the field must stay put */}
      <PageBackdrop />
      <PageTransition>
        {/* The header is fixed, so the top padding is its height plus the page's own */}
        <main
          id="main"
          className="mx-auto w-full max-w-7xl space-y-8 px-4 pt-[calc(var(--header-h)+2.5rem)] pb-16 sm:space-y-10 sm:px-8 sm:pb-24"
        >
          <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <div className="space-y-4">
              {/* rise-line: the heading rises into place, like the landing headline */}
              <h1 className="type-condensed text-5xl leading-[0.95] font-extrabold sm:text-6xl">
                <span className="rise-line">
                  <span>Portfolio overview</span>
                </span>
              </h1>
              <p className="text-muted-foreground max-w-2xl text-base leading-relaxed">
                Worked out from the transactions you&apos;ve saved. Prices are the ones you entered
                or imported, not live market quotes.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/investments/new" className={buttonVariants({ size: "xl" })}>
                <Plus aria-hidden />
                Add investment
              </Link>
              <Link href="/import" className={buttonVariants({ variant: "outline", size: "xl" })}>
                Import
              </Link>
            </div>
          </header>

          {/* The heading above is static; everything below needs the signed-in user */}
          <Suspense fallback={<DashboardSkeleton />}>
            <PortfolioDashboard />
          </Suspense>
        </main>
      </PageTransition>
    </>
  );
}

async function PortfolioDashboard() {
  // Server-side check: the proxy already redirects signed-out visitors, but
  // the page never relies on that alone. Nothing below renders until it passes.
  await requireUser();

  let portfolio;
  try {
    portfolio = await getPortfolio();
  } catch (error) {
    if (error instanceof SetupNeededError) return <SetupNeeded />;
    throw error;
  }

  // Sold-out positions aren't holdings any more
  const open = portfolio.positions.filter((p) => !p.closed);
  if (open.length === 0) return <EmptyPortfolio />;

  const openAssets = new Map(open.map((p) => [p.asset.id, p.asset]));
  const flows = Object.fromEntries(open.map((p) => [p.asset.id, p.flows]));
  // Every buy and sale of what is held now, for the money-put-in chart
  const contributions: Contribution[] = portfolio.transactions
    .filter((t) => openAssets.has(t.asset_id) && t.kind !== "dividend")
    .map((t) => {
      const asset = openAssets.get(t.asset_id)!;
      return {
        id: t.id,
        name: asset.name,
        assetType: asset.asset_type,
        buyDate: t.trade_date,
        invested: t.kind === "buy" ? t.amount + t.fees : -(t.amount - t.fees),
      };
    });
  const unpriced = open.filter((p) => !p.priceKnown).map((p) => p.asset.name);

  return (
    <div className="space-y-4 sm:space-y-6">
      {unpriced.length > 0 && (
        <p
          role="status"
          className="border-bullion/40 bg-bullion/10 text-bullion rounded-md border p-3 text-sm"
        >
          {unpriced.length === 1
            ? `${unpriced[0]} has no current price, so it is shown at what you paid. Open it to add today's price.`
            : `${unpriced.length} investments have no current price, so they are shown at what you paid. Open each one to add today's price.`}
        </p>
      )}
      <DashboardView
        holdings={open.map(positionToHolding)}
        asOf={todayInIndia()}
        flows={flows}
        contributions={contributions}
        linkToInvestments
        unpricedIds={open.filter((p) => !p.priceKnown).map((p) => p.asset.id)}
      />
    </div>
  );
}

/** A new account: the three ways to add investments, and the demo to look around first. */
function EmptyPortfolio() {
  const ways = [
    {
      href: "/investments/new",
      Icon: PencilLine,
      title: "Add one by hand",
      body: "Pick the type, then enter what you bought, what you paid and when.",
    },
    {
      href: "/import",
      Icon: Type,
      title: "Describe it in words",
      body: "“Bought 10 Reliance shares at ₹1,450 on 15 Nov 2025.” Review it, then save.",
    },
    {
      href: "/import",
      Icon: FileText,
      title: "Import a statement",
      body: "Upload a CAMS or KFintech CAS, or a broker statement. Read in memory, never stored.",
    },
  ];
  return (
    <section
      aria-labelledby="empty-heading"
      className="border-line bg-card space-y-8 rounded-lg border p-6 sm:p-10"
    >
      <div className="max-w-2xl space-y-3">
        <h2
          id="empty-heading"
          className="type-condensed text-4xl leading-none font-extrabold sm:text-5xl"
        >
          Add your first investment
        </h2>
        <p className="text-muted-foreground text-base leading-relaxed">
          Your dashboard fills in as you add investments. Choose whichever way is quickest for you.
        </p>
      </div>
      <ul className="grid gap-4 md:grid-cols-3">
        {ways.map(({ href, Icon, title, body }) => (
          <li key={title}>
            <Link
              href={href}
              className="border-line hover:border-bullion/60 group flex h-full flex-col gap-3 rounded-lg border p-5 transition-colors"
            >
              <Icon className="text-bullion size-6" aria-hidden />
              <span className="type-condensed text-2xl leading-none font-bold group-hover:underline">
                {title}
              </span>
              <span className="text-muted-foreground text-sm leading-relaxed">{body}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-sm">
        Want to see it with data first?{" "}
        <Link href="/demo" className="text-link underline underline-offset-4">
          Open the demo
        </Link>
        .
      </p>
    </section>
  );
}

function SetupNeeded() {
  return (
    <section
      role="alert"
      className="border-destructive/40 bg-destructive/10 space-y-3 rounded-lg border p-6"
    >
      <h2 className="type-condensed text-3xl leading-none font-bold">
        The database isn&apos;t set up yet
      </h2>
      <p className="text-sm leading-relaxed">
        Run <code>supabase/migrations/20261123120000_investments.sql</code> once in the Supabase SQL
        editor, then reload this page.
      </p>
    </section>
  );
}
