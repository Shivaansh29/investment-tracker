import type { Metadata } from "next";
import { Suspense } from "react";
import { ImportHistory } from "@/components/import/import-history";
import { ImportWorkspace } from "@/components/import/import-workspace";
import { PageFrame, Panel } from "@/components/investments/page-frame";
import { requireUser } from "@/lib/auth";
import { todayInIndia } from "@/lib/ingest/parse";
import { getImportHistory } from "@/lib/investments/queries";

export const metadata: Metadata = { title: "Import investments · Investment Tracker" };

export default function ImportPage() {
  return (
    <PageFrame
      title="Import investments"
      description={
        <p>
          Add several at once by describing them in words or uploading a statement. You review
          everything before it&apos;s saved.
        </p>
      }
    >
      <Panel>
        <Suspense fallback={<p className="text-muted-foreground text-sm">Loading…</p>}>
          <Workspace />
        </Suspense>
      </Panel>
      <Panel
        title="Import history"
        description="Each import, where it came from, and a way to undo it."
      >
        <Suspense fallback={<p className="text-muted-foreground text-sm">Loading…</p>}>
          <History />
        </Suspense>
      </Panel>
    </PageFrame>
  );
}

async function Workspace() {
  await requireUser();
  return <ImportWorkspace today={todayInIndia()} />;
}

async function History() {
  await requireUser();
  return <ImportHistory imports={await getImportHistory()} />;
}
