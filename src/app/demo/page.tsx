import type { Metadata } from "next";
import Link from "next/link";
import { PageBackdrop } from "@/components/backdrop/page-backdrop";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { PageTransition } from "@/components/page-transition";
import { buttonVariants } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { SAMPLE_HOLDINGS, SAMPLE_PRICES_AS_OF } from "@/lib/sample-data";

export const metadata: Metadata = {
  title: "Demo · Investment Tracker",
  description:
    "Explore the Investment Tracker dashboard with a sample Indian portfolio. No account needed.",
};

/**
 * The dashboard with the sample portfolio, open to everyone: no account, no
 * sign-in. It renders the same DashboardView as /dashboard, so the demo always
 * matches the real thing. Nothing here reads or writes any user's data, which
 * is why it can skip the auth check that /dashboard does.
 */
export default function DemoPage() {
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
          <header className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <h1 className="type-condensed text-5xl leading-[0.95] font-extrabold sm:text-6xl">
                <span className="rise-line">
                  <span>Demo dashboard</span>
                </span>
              </h1>
              <span className="type-wide border-line text-bullion rounded-[3px] border px-2 py-1 text-xs font-semibold">
                Sample data
              </span>
            </div>
            <p className="text-muted-foreground max-w-2xl text-base leading-relaxed">
              No account needed. This is the real dashboard on an example Indian portfolio: point at
              the charts, filter and sort the holdings, and open any holding for its details. Prices
              are illustrative, dated {formatDate(SAMPLE_PRICES_AS_OF)}, not live market data.
            </p>
          </header>

          <DashboardView holdings={SAMPLE_HOLDINGS} asOf={SAMPLE_PRICES_AS_OF} />

          <section
            aria-labelledby="demo-next-heading"
            className="border-line bg-card flex flex-col gap-6 rounded-lg border p-6 sm:p-8 md:flex-row md:items-center md:justify-between"
          >
            <div className="space-y-2">
              <h2
                id="demo-next-heading"
                className="type-condensed text-3xl leading-none font-bold sm:text-4xl"
              >
                Get your own dashboard
              </h2>
              <p className="text-muted-foreground max-w-xl text-base leading-relaxed">
                Create a free account to open the dashboard under your name. Adding your own
                holdings comes next.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <Link href="/signup" className={buttonVariants({ size: "xl" })}>
                Create account
              </Link>
              <Link href="/login" className={buttonVariants({ variant: "outline", size: "xl" })}>
                Log in
              </Link>
            </div>
          </section>
        </main>
      </PageTransition>
    </>
  );
}
