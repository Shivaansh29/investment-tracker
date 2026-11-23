"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveDrafts } from "@/app/investments/actions";
import { ASSET_TYPE_COLORS } from "@/components/charts/chart-colors";
import { FormMessage, TextAreaField, TextField } from "@/components/investments/fields";
import { Button } from "@/components/ui/button";
import { formatINRWhole, formatSignedINR, formatSignedPercent } from "@/lib/format";
import { parseIndianNumber } from "@/lib/ingest/parse";
import { ASSET_FIELD_COPY } from "@/lib/investments/asset-fields";
import {
  checkDraft,
  completeAmounts,
  emptyDraft,
  isBlocking,
  type Draft,
} from "@/lib/investments/drafts";
import { ASSET_TYPE_LABELS, type AssetType } from "@/lib/types";
import { cn } from "@/lib/utils";

const TYPES: AssetType[] = ["stock", "mutual_fund", "etf", "fd", "gold", "crypto", "other"];

type Values = {
  name: string;
  id: string;
  folio: string;
  quantity: string;
  price: string;
  tradeDate: string;
  currentPrice: string;
  priceAsOf: string;
  interestRate: string;
  maturityDate: string;
  notes: string;
};

/** Text typed into a number field, or null when empty or not a number. */
const numberOrNull = (text: string) => (text.trim() === "" ? null : parseIndianNumber(text));

/**
 * The manual "Add investment" form. Its fields follow the asset type (a fixed deposit
 * has an amount, a rate and a maturity date; a fund has units and NAV). It builds the
 * same draft as the other two ways in, checks it with the same rules, and only then
 * sends it to the server, which checks it again before saving.
 */
export function InvestmentForm({ today }: { today: string }) {
  const router = useRouter();
  const [assetType, setAssetType] = useState<AssetType>("stock");
  const [values, setValues] = useState<Values>({
    name: "",
    id: "",
    folio: "",
    quantity: "",
    price: "",
    tradeDate: "",
    currentPrice: "",
    priceAsOf: today,
    interestRate: "",
    maturityDate: "",
    notes: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  const copy = ASSET_FIELD_COPY[assetType];
  const isFd = assetType === "fd";
  const set = (key: keyof Values) => (value: string) => setValues((v) => ({ ...v, [key]: value }));

  function toDraft(): { draft: Draft; parseErrors: Record<string, string> } {
    const parseErrors: Record<string, string> = {};
    const read = (key: keyof Values, label: string) => {
      const text = values[key];
      const n = numberOrNull(text);
      if (text.trim() !== "" && n === null)
        parseErrors[key] = `Enter ${label} as a number, like 1,450.50.`;
      return n;
    };
    const quantity = isFd ? 1 : read("quantity", "the quantity");
    const price = read("price", isFd ? "the amount" : "the price");
    const currentPrice = read("currentPrice", isFd ? "the current value" : "the current price");
    const interestRate = read("interestRate", "the rate");
    const draft = completeAmounts(
      emptyDraft({
        assetType,
        name: values.name.trim() || null,
        symbol: copy.idField === "symbol" ? values.id.trim() || null : null,
        schemeCode: copy.idField === "schemeCode" ? values.id.trim() || null : null,
        folio: assetType === "mutual_fund" ? values.folio.trim() || null : null,
        kind: "buy",
        tradeDate: values.tradeDate || null,
        quantity,
        price,
        currentPrice,
        priceAsOf: currentPrice !== null ? values.priceAsOf || null : null,
        interestRate: isFd ? interestRate : null,
        maturityDate: isFd ? values.maturityDate || null : null,
        notes: values.notes.trim() || null,
      }),
    );
    return { draft, parseErrors };
  }

  // A live preview of what is being added
  const preview = (() => {
    const { draft } = toDraft();
    if (!draft.quantity || draft.price === null) return null;
    const invested = draft.quantity * draft.price;
    const worth = draft.currentPrice !== null ? draft.quantity * draft.currentPrice : null;
    return { invested, worth, gain: worth !== null ? worth - invested : null };
  })();

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    const { draft, parseErrors } = toDraft();
    const fieldErrors: Record<string, string> = { ...parseErrors };
    for (const issue of checkDraft(draft, today)) {
      if (issue.level === "check") continue;
      // The form's fields are named slightly differently from the draft's
      const key =
        issue.field === "amount" ? "price" : issue.field === "symbol" ? "id" : issue.field;
      fieldErrors[key] ??= issue.message;
    }
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0 || isBlocking(checkDraft(draft, today))) {
      setFormError("Check the highlighted fields.");
      // Move to the first field with a problem
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
      );
      return;
    }
    startSaving(async () => {
      const result = await saveDrafts({ source: "manual", drafts: [draft] });
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      router.push(result.assetIds[0] ? `/investments/${result.assetIds[0]}` : "/dashboard");
    });
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-8">
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Type of investment</legend>
        <div className="flex flex-wrap gap-2">
          {TYPES.map((type) => (
            <label
              key={type}
              className={cn(
                "has-focus-visible:outline-bullion flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3.5 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
                assetType === type
                  ? "border-bullion text-foreground"
                  : "border-line text-muted-foreground hover:text-foreground",
              )}
            >
              <input
                type="radio"
                name="assetType"
                value={type}
                checked={assetType === type}
                onChange={() => {
                  setAssetType(type);
                  setErrors({});
                }}
                className="sr-only"
              />
              <span
                aria-hidden
                className="size-2.5 rounded-[2px]"
                style={{ backgroundColor: ASSET_TYPE_COLORS[type] }}
              />
              {ASSET_TYPE_LABELS[type]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          label={copy.name}
          placeholder={copy.namePlaceholder}
          value={values.name}
          onChange={set("name")}
          error={errors.name}
          required
          className="sm:col-span-2"
        />
        {copy.idField && (
          <TextField
            label={copy.idLabel!}
            placeholder={copy.idPlaceholder}
            value={values.id}
            onChange={set("id")}
            error={errors.id}
          />
        )}
        {assetType === "mutual_fund" && (
          <TextField
            label="Folio number (optional)"
            placeholder="e.g. 12345678/90"
            value={values.folio}
            onChange={set("folio")}
          />
        )}
        {!isFd && (
          <TextField
            label={copy.quantity}
            inputMode="decimal"
            value={values.quantity}
            onChange={set("quantity")}
            error={errors.quantity}
            required
          />
        )}
        <TextField
          label={copy.price}
          inputMode="decimal"
          value={values.price}
          onChange={set("price")}
          error={errors.price}
          hint={isFd ? undefined : "Include charges if you want them in your cost."}
          required
        />
        <TextField
          label={copy.tradeDate}
          type="date"
          value={values.tradeDate}
          onChange={set("tradeDate")}
          error={errors.tradeDate}
          required
        />
        {isFd && (
          <>
            <TextField
              label="Interest rate (% a year, optional)"
              inputMode="decimal"
              value={values.interestRate}
              onChange={set("interestRate")}
              error={errors.interestRate}
            />
            <TextField
              label="Maturity date (optional)"
              type="date"
              value={values.maturityDate}
              onChange={set("maturityDate")}
              error={errors.maturityDate}
            />
          </>
        )}
      </div>

      <fieldset className="border-line space-y-4 rounded-lg border p-4 sm:p-5">
        <legend className="px-1 text-sm font-medium">Current {isFd ? "value" : "price"}</legend>
        <p className="text-muted-foreground text-sm">
          Prices aren&apos;t fetched live yet, so enter today&apos;s {isFd ? "value" : "price"}{" "}
          yourself. Leave it empty and the investment is shown at what you paid.
        </p>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label={copy.currentPrice}
            inputMode="decimal"
            value={values.currentPrice}
            onChange={set("currentPrice")}
            error={errors.currentPrice}
          />
          <TextField
            label="As of"
            type="date"
            value={values.priceAsOf}
            onChange={set("priceAsOf")}
            error={errors.priceAsOf}
          />
        </div>
      </fieldset>

      <TextAreaField
        label="Notes (optional)"
        value={values.notes}
        onChange={set("notes")}
        error={errors.notes}
        rows={2}
      />

      {preview && (
        <dl
          className="border-line grid grid-cols-3 gap-4 rounded-lg border p-4 text-sm tabular-nums"
          aria-live="polite"
        >
          <div>
            <dt className="text-muted-foreground">Invested</dt>
            <dd className="mt-1 text-lg font-medium">{formatINRWhole(preview.invested)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Worth now</dt>
            <dd className="mt-1 text-lg font-medium">
              {preview.worth !== null ? formatINRWhole(preview.worth) : "At cost"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Return</dt>
            <dd
              className={cn(
                "mt-1 text-lg font-medium",
                preview.gain !== null && (preview.gain >= 0 ? "text-gain" : "text-loss"),
              )}
            >
              {preview.gain !== null && preview.invested > 0
                ? `${formatSignedINR(preview.gain)} (${formatSignedPercent((preview.gain / preview.invested) * 100)})`
                : "—"}
            </dd>
          </div>
        </dl>
      )}

      {formError && <FormMessage tone="error">{formError}</FormMessage>}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="xl" disabled={saving}>
          {saving ? "Adding…" : "Add investment"}
        </Button>
      </div>
    </form>
  );
}
