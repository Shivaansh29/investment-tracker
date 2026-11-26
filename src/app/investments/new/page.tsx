import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { InvestmentForm } from "@/components/investments/investment-form";
import { PageFrame, Panel } from "@/components/investments/page-frame";
import { requireUser } from "@/lib/auth";
import { todayInIndia } from "@/lib/ingest/parse";

export const metadata: Metadata = { title: "Add an investment · Investment Tracker" };

export default function NewInvestmentPage() {
  return (
    <PageFrame
      title="Add an investment"
      description={
        <p>
          Enter what you bought and what you paid. To add several at once, you can also{" "}
          <Link href="/import" className="text-link underline underline-offset-4">
            describe them in words or import a statement
          </Link>
          .
        </p>
      }
    >
      <Panel>
        <Suspense fallback={<p className="text-muted-foreground text-sm">Loading the form…</p>}>
          <Form />
        </Suspense>
      </Panel>
    </PageFrame>
  );
}

async function Form() {
  await requireUser();
  // Today in India, so "the date can't be in the future" matches the user's calendar
  return <InvestmentForm today={todayInIndia()} />;
}
