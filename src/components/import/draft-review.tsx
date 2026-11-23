"use client";

import { useState } from "react";
import { CircleAlert, Copy, Info } from "lucide-react";
import { SelectField, TextField } from "@/components/investments/fields";
import { Button } from "@/components/ui/button";
import { formatINRWhole } from "@/lib/format";
import { parseIndianNumber } from "@/lib/ingest/parse";
import {
  checkDraft,
  completeAmounts,
  isBlocking,
  type Draft,
  type DraftField,
  type DraftIssue,
} from "@/lib/investments/drafts";
import { ASSET_TYPES, ASSET_TYPE_LABELS, type AssetType } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The review step shared by text and statement imports. Every value read from the
 * text or the PDF is an editable field; missing ones are marked and block saving,
 * guessed ones are marked for checking, duplicates start unticked. Nothing is saved
 * until the user presses the save button.
 */
export function DraftReview({
  drafts,
  onChange,
  today,
  onSave,
  saving,
  saveLabel,
}: {
  drafts: Draft[];
  onChange: (drafts: Draft[]) => void;
  today: string;
  onSave: () => void;
  saving: boolean;
  saveLabel: string;
}) {
  const [bulkDate, setBulkDate] = useState("");
  const update = (key: string, patch: Partial<Draft>) =>
    onChange(
      drafts.map((d) =>
        d.key === key ? { ...d, ...patch, flags: d.flags.filter((f) => !(f.field in patch)) } : d,
      ),
    );

  const included = drafts.filter((d) => d.include);
  const blockingRows = included.filter((d) =>
    isBlocking(checkDraft(completeAmounts(d), today)),
  ).length;
  const missingDates = drafts.filter((d) => d.include && !d.tradeDate).length;
  const total = included.reduce(
    (n, d) =>
      n + (completeAmounts(d).amount ?? 0) * (d.kind === "sell" ? -1 : d.kind === "buy" ? 1 : 0),
    0,
  );

  return (
    <div className="space-y-6">
      <div className="border-line flex flex-wrap items-end justify-between gap-4 border-b pb-4">
        <p className="text-sm">
          <span className="font-medium">{included.length}</span> of {drafts.length} ticked to save
          {included.length > 0 && (
            <span className="text-muted-foreground">
              , {formatINRWhole(Math.abs(total))} net {total >= 0 ? "bought" : "sold"}
            </span>
          )}
          {blockingRows > 0 && (
            <span className="text-destructive font-medium">
              . {blockingRows} {blockingRows === 1 ? "row needs" : "rows need"} attention before
              saving.
            </span>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => onChange(drafts.map((d) => ({ ...d, include: true })))}
          >
            Tick all
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => onChange(drafts.map((d) => ({ ...d, include: false })))}
          >
            Untick all
          </Button>
        </div>
      </div>

      {missingDates > 1 && (
        <div className="border-line bg-panel flex flex-wrap items-end gap-3 rounded-lg border p-4">
          <TextField
            label={`Use one date for the ${missingDates} rows without one`}
            type="date"
            value={bulkDate}
            onChange={setBulkDate}
            hint="Only if you know they were bought on the same day."
            className="min-w-56 flex-1"
          />
          <Button
            type="button"
            size="xl"
            variant="secondary"
            disabled={!bulkDate}
            onClick={() =>
              onChange(
                drafts.map((d) => (d.include && !d.tradeDate ? { ...d, tradeDate: bulkDate } : d)),
              )
            }
          >
            Apply date
          </Button>
        </div>
      )}

      <ol className="space-y-4">
        {drafts.map((d, index) => (
          <DraftCard
            key={d.key}
            draft={d}
            index={index}
            today={today}
            onChange={(patch) => update(d.key, patch)}
          />
        ))}
      </ol>

      <div className="border-line flex flex-wrap items-center gap-4 border-t pt-6">
        <Button
          type="button"
          size="xl"
          onClick={onSave}
          disabled={saving || included.length === 0 || blockingRows > 0}
        >
          {saving ? "Saving…" : saveLabel}
        </Button>
        <p className="text-muted-foreground text-sm">
          {included.length === 0
            ? "Tick at least one row."
            : blockingRows > 0
              ? "Fill in the marked fields first."
              : "Nothing is saved until you press this."}
        </p>
      </div>
    </div>
  );
}

const num = (text: string) => (text.trim() === "" ? null : parseIndianNumber(text));
const show = (n: number | null) => (n === null ? "" : String(n));

function DraftCard({
  draft,
  index,
  today,
  onChange,
}: {
  draft: Draft;
  index: number;
  today: string;
  onChange: (patch: Partial<Draft>) => void;
}) {
  // Number fields keep the text as typed, so "1,450." isn't reformatted mid-typing
  const [typed, setTyped] = useState<Partial<Record<DraftField, string>>>({});
  const issues = draft.include ? checkDraft(completeAmounts(draft), today) : [];
  const byField = (field: DraftField) => issues.find((i) => i.field === field);
  const errorFor = (field: DraftField) => {
    const i = byField(field);
    return i && i.level !== "check" ? i.message : undefined;
  };
  const noteFor = (field: DraftField) => {
    const i = byField(field);
    return i?.level === "check" ? i.message : undefined;
  };
  const general = issues.filter((i: DraftIssue) => i.field === "general");

  const numberField = (field: "quantity" | "price" | "amount" | "currentPrice", label: string) => (
    <TextField
      label={label}
      inputMode="decimal"
      value={typed[field] ?? show(draft[field])}
      onChange={(text) => {
        setTyped((t) => ({ ...t, [field]: text }));
        onChange({ [field]: num(text) });
      }}
      error={
        typed[field]?.trim() && num(typed[field]!) === null ? "Enter a number." : errorFor(field)
      }
      note={noteFor(field)}
    />
  );

  return (
    <li
      className={cn(
        "border-line rounded-lg border p-4 transition-opacity sm:p-5",
        draft.include ? "bg-card" : "bg-background opacity-70",
      )}
    >
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          id={`include-${draft.key}`}
          checked={draft.include}
          onChange={(e) => onChange({ include: e.target.checked })}
          className="accent-bullion mt-1 size-5 shrink-0"
        />
        <label htmlFor={`include-${draft.key}`} className="min-w-0 flex-1 cursor-pointer">
          <span className="block font-medium">
            <span className="text-muted-foreground tabular-nums">{index + 1}. </span>
            {draft.name ?? "Unnamed investment"}
          </span>
          {draft.description && (
            <span className="text-muted-foreground block truncate text-sm">
              “{draft.description}”
            </span>
          )}
        </label>
        {draft.duplicate && (
          <span className="border-bullion/50 text-bullion inline-flex shrink-0 items-center gap-1 rounded-[3px] border px-2 py-0.5 text-xs font-semibold">
            <Copy className="size-3" aria-hidden />
            {draft.duplicate === "saved" ? "Already saved" : "Repeated"}
          </span>
        )}
      </div>

      {draft.include && (
        <div className="mt-4 space-y-4">
          {general.map((i) => (
            <p
              key={i.message}
              className={cn(
                "flex items-start gap-2 text-sm",
                i.level === "check" ? "text-bullion" : "text-destructive font-medium",
              )}
            >
              {i.level === "check" ? (
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              ) : (
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              )}
              {i.message}
            </p>
          ))}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SelectField<AssetType>
              label="Type"
              value={draft.assetType ?? ""}
              placeholder="Choose a type"
              onChange={(assetType) => onChange({ assetType })}
              options={ASSET_TYPES.map((t) => ({ value: t, label: ASSET_TYPE_LABELS[t] }))}
              error={errorFor("assetType")}
              note={noteFor("assetType")}
            />
            <TextField
              label="Name"
              value={draft.name ?? ""}
              onChange={(name) => onChange({ name: name || null })}
              error={errorFor("name")}
              note={noteFor("name")}
              className="sm:col-span-1 lg:col-span-2"
            />
            <TextField
              label="Symbol (optional)"
              value={draft.symbol ?? ""}
              onChange={(symbol) => onChange({ symbol: symbol || null })}
              error={errorFor("symbol")}
              note={noteFor("symbol")}
            />
            <SelectField
              label="What happened"
              value={draft.kind}
              onChange={(kind) => onChange({ kind })}
              options={[
                { value: "buy", label: "Bought" },
                { value: "sell", label: "Sold" },
                { value: "dividend", label: "Dividend" },
              ]}
            />
            <TextField
              label="Date"
              type="date"
              value={draft.tradeDate ?? ""}
              onChange={(tradeDate) => onChange({ tradeDate: tradeDate || null })}
              error={errorFor("tradeDate")}
              note={noteFor("tradeDate")}
            />
            {draft.kind !== "dividend" &&
              numberField(
                "quantity",
                draft.assetType === "fd" ? "Deposits (usually 1)" : "Quantity",
              )}
            {draft.kind !== "dividend" && numberField("price", "Price per unit (₹)")}
            {numberField("amount", draft.kind === "dividend" ? "Amount received (₹)" : "Total (₹)")}
            {draft.kind === "buy" && numberField("currentPrice", "Current price (₹)")}
            {draft.kind === "buy" && (
              <TextField
                label="Price as of"
                type="date"
                value={draft.priceAsOf ?? ""}
                onChange={(priceAsOf) => onChange({ priceAsOf: priceAsOf || null })}
                error={errorFor("priceAsOf")}
                note={noteFor("priceAsOf")}
              />
            )}
          </div>
        </div>
      )}
    </li>
  );
}
