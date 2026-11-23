"use client";

import { useRouter } from "next/navigation";
import { undoImport } from "@/app/investments/actions";
import { ConfirmButton } from "@/components/investments/confirm-button";
import { formatDate } from "@/lib/format";
import { FORMAT_LABELS, type StatementFormat } from "@/lib/ingest/pdf/statements";
import type { ImportBatchRow } from "@/lib/investments/model";

/** Past imports: what came from where, with a way to undo one. */
export function ImportHistory({ imports }: { imports: ImportBatchRow[] }) {
  const router = useRouter();
  if (imports.length === 0) {
    return <p className="text-muted-foreground text-sm">Nothing imported yet.</p>;
  }
  return (
    <ul className="border-line divide-line divide-y border-y">
      {imports.map((b) => {
        const what =
          b.source === "statement"
            ? (FORMAT_LABELS[b.statement_format as StatementFormat] ?? "Statement")
            : "Typed description";
        return (
          <li key={b.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{b.file_name ?? what}</p>
              <p className="text-muted-foreground text-sm">
                {b.file_name ? `${what} · ` : ""}
                {b.record_count} {b.record_count === 1 ? "transaction" : "transactions"} · imported{" "}
                {formatDate(b.created_at.slice(0, 10))}
              </p>
            </div>
            <ConfirmButton
              label="Undo"
              variant="outline"
              size="lg"
              title="Undo this import?"
              description="This deletes the transactions it added, and any investment left with none. Investments you also added to in other ways keep those transactions. It can't be undone."
              confirmLabel="Undo import"
              onConfirm={async () => {
                const result = await undoImport(b.id);
                if (!result.ok) return result.error;
                router.refresh();
              }}
            />
          </li>
        );
      })}
    </ul>
  );
}
