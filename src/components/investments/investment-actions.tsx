"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import {
  addTransaction,
  deleteInvestment,
  deleteTransaction,
  updateInvestment,
  type InvestmentDetails,
} from "@/app/investments/actions";
import { ConfirmButton } from "@/components/investments/confirm-button";
import {
  FormMessage,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/investments/fields";
import { Button } from "@/components/ui/button";
import { parseIndianNumber } from "@/lib/ingest/parse";
import { ASSET_FIELD_COPY } from "@/lib/investments/asset-fields";
import type { AssetRow, TransactionKind } from "@/lib/investments/model";
import { ASSET_TYPES, ASSET_TYPE_LABELS } from "@/lib/types";

const num = (text: string) => (text.trim() === "" ? null : parseIndianNumber(text));
const text = (value: string | number | null | undefined) =>
  value === null || value === undefined ? "" : String(value);

/** Edit an investment's details and its current price. */
export function EditInvestmentForm({ asset, today }: { asset: AssetRow; today: string }) {
  const router = useRouter();
  const [v, setV] = useState({
    name: asset.name,
    assetType: asset.asset_type,
    symbol: text(asset.symbol),
    isin: text(asset.isin),
    schemeCode: text(asset.scheme_code),
    folio: text(asset.folio),
    currentPrice: text(asset.current_price),
    priceAsOf: asset.price_as_of ?? today,
    interestRate: text(asset.interest_rate),
    maturityDate: text(asset.maturity_date),
    notes: text(asset.notes),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "note"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (key: keyof typeof v) => (value: string) => setV((s) => ({ ...s, [key]: value }));
  const copy = ASSET_FIELD_COPY[v.assetType];

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const currentPrice = num(v.currentPrice);
    const interestRate = num(v.interestRate);
    const local: Record<string, string> = {};
    if (v.currentPrice.trim() && currentPrice === null)
      local.currentPrice = "Enter the price as a number.";
    if (v.interestRate.trim() && interestRate === null)
      local.interestRate = "Enter the rate as a number.";
    if (Object.keys(local).length) {
      setErrors(local);
      setMessage({ tone: "error", text: "Check the highlighted fields." });
      return;
    }
    const details: InvestmentDetails = {
      name: v.name,
      assetType: v.assetType,
      symbol: v.symbol.trim() || null,
      isin: v.isin.trim() || null,
      schemeCode: v.schemeCode.trim() || null,
      folio: v.folio.trim() || null,
      currentPrice,
      priceAsOf: currentPrice === null ? null : v.priceAsOf || null,
      interestRate,
      maturityDate: v.maturityDate || null,
      notes: v.notes.trim() || null,
    };
    start(async () => {
      const result = await updateInvestment(asset.id, details);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        setMessage({ tone: "error", text: result.error });
        return;
      }
      setErrors({});
      setMessage({ tone: "note", text: "Saved." });
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          label="Name"
          value={v.name}
          onChange={set("name")}
          error={errors.name}
          className="sm:col-span-2"
        />
        <SelectField
          label="Type"
          value={v.assetType}
          onChange={(value) => setV((s) => ({ ...s, assetType: value }))}
          options={ASSET_TYPES.map((t) => ({ value: t, label: ASSET_TYPE_LABELS[t] }))}
        />
        <TextField label="Symbol" value={v.symbol} onChange={set("symbol")} error={errors.symbol} />
        <TextField label="ISIN" value={v.isin} onChange={set("isin")} error={errors.isin} />
        {v.assetType === "mutual_fund" && (
          <>
            <TextField label="AMFI scheme code" value={v.schemeCode} onChange={set("schemeCode")} />
            <TextField label="Folio number" value={v.folio} onChange={set("folio")} />
          </>
        )}
        <TextField
          label={copy.currentPrice}
          inputMode="decimal"
          value={v.currentPrice}
          onChange={set("currentPrice")}
          error={errors.currentPrice}
          hint="Leave empty if you don't know it: it will be shown at cost."
        />
        <TextField
          label="Price as of"
          type="date"
          value={v.priceAsOf}
          onChange={set("priceAsOf")}
          error={errors.priceAsOf}
        />
        {v.assetType === "fd" && (
          <>
            <TextField
              label="Interest rate (% a year)"
              inputMode="decimal"
              value={v.interestRate}
              onChange={set("interestRate")}
              error={errors.interestRate}
            />
            <TextField
              label="Maturity date"
              type="date"
              value={v.maturityDate}
              onChange={set("maturityDate")}
            />
          </>
        )}
        <TextAreaField
          label="Notes"
          value={v.notes}
          onChange={set("notes")}
          rows={2}
          className="sm:col-span-2"
        />
      </div>
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      <Button type="submit" size="xl" disabled={pending}>
        {pending ? "Saving…" : "Save changes"}
      </Button>
    </form>
  );
}

/** Add a buy, a sell or a dividend to an investment. */
export function AddTransactionForm({
  assetId,
  assetType,
  today,
}: {
  assetId: string;
  assetType: AssetRow["asset_type"];
  today: string;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<TransactionKind>("buy");
  const [v, setV] = useState({ tradeDate: today, quantity: "", price: "", amount: "", fees: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "note"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (key: keyof typeof v) => (value: string) => setV((s) => ({ ...s, [key]: value }));
  const copy = ASSET_FIELD_COPY[assetType];

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const quantity = num(v.quantity);
    const price = num(v.price);
    const amount = num(v.amount);
    const fees = num(v.fees) ?? 0;
    const local: Record<string, string> = {};
    for (const [key, raw, value] of [
      ["quantity", v.quantity, quantity],
      ["price", v.price, price],
      ["amount", v.amount, amount],
      ["fees", v.fees, num(v.fees)],
    ] as const) {
      if (raw.trim() && value === null) local[key] = "Enter a number, like 1,450.50.";
    }
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    start(async () => {
      const result = await addTransaction(assetId, {
        kind,
        tradeDate: v.tradeDate,
        quantity,
        price,
        amount,
        fees,
      });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        setMessage({ tone: "error", text: result.error });
        return;
      }
      setErrors({});
      setV({ tradeDate: today, quantity: "", price: "", amount: "", fees: "" });
      setMessage({ tone: "note", text: "Added." });
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-3">
        <SelectField
          label="What happened"
          value={kind}
          onChange={setKind}
          options={[
            { value: "buy", label: "Bought more" },
            { value: "sell", label: "Sold" },
            { value: "dividend", label: "Dividend received" },
          ]}
        />
        <TextField
          label="Date"
          type="date"
          value={v.tradeDate}
          onChange={set("tradeDate")}
          error={errors.tradeDate}
        />
        {kind === "dividend" ? (
          <TextField
            label="Amount received (₹)"
            inputMode="decimal"
            value={v.amount}
            onChange={set("amount")}
            error={errors.amount}
          />
        ) : (
          <>
            <TextField
              label={copy.quantity || "Quantity"}
              inputMode="decimal"
              value={v.quantity}
              onChange={set("quantity")}
              error={errors.quantity}
            />
            <TextField
              label="Price per unit (₹)"
              inputMode="decimal"
              value={v.price}
              onChange={set("price")}
              error={errors.price}
              hint="Or give the total instead."
            />
            <TextField
              label="Total (₹, optional)"
              inputMode="decimal"
              value={v.amount}
              onChange={set("amount")}
              error={errors.amount}
            />
            <TextField
              label="Charges (₹, optional)"
              inputMode="decimal"
              value={v.fees}
              onChange={set("fees")}
              error={errors.fees}
            />
          </>
        )}
      </div>
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      <Button type="submit" size="xl" disabled={pending}>
        {pending ? "Adding…" : "Add transaction"}
      </Button>
    </form>
  );
}

export function DeleteInvestmentButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      label={
        <>
          <Trash2 aria-hidden /> Delete investment
        </>
      }
      title={`Delete ${name}?`}
      description="This removes the investment and all of its transactions. It can't be undone."
      confirmLabel="Delete investment"
      onConfirm={async () => {
        const result = await deleteInvestment(id);
        if (!result.ok) return result.error;
        router.push("/dashboard");
      }}
    />
  );
}

export function DeleteTransactionButton({ id, summary }: { id: string; summary: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      label={
        <>
          <Trash2 aria-hidden />
          <span className="sr-only">Delete {summary}</span>
        </>
      }
      variant="ghost"
      size="lg"
      className="size-10 px-0"
      title="Delete this transaction?"
      description={`${summary}. It can't be undone.`}
      confirmLabel="Delete transaction"
      onConfirm={async () => {
        const result = await deleteTransaction(id);
        if (!result.ok) return result.error;
        router.refresh();
      }}
    />
  );
}
