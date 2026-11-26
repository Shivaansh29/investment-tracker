"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { todayInIndia } from "@/lib/ingest/parse";
import { readPdf } from "@/lib/ingest/pdf/read-pdf";
import { parseStatement, type StatementFormat } from "@/lib/ingest/pdf/statements";
import {
  checkDraft,
  completeAmounts,
  draftFingerprint,
  isBlocking,
  markDuplicates,
  submittedDraftsSchema,
  toSaveItems,
  type Draft,
  type DraftIssue,
} from "@/lib/investments/drafts";
import { identityKey, sha256Hex } from "@/lib/investments/identity";
import type { RecordSource } from "@/lib/investments/model";
import { buildPosition } from "@/lib/investments/positions";
import {
  findImportByFile,
  getInvestment,
  getSavedFingerprints,
  readAll,
} from "@/lib/investments/queries";
import { createClient } from "@/lib/supabase/server";
import { ASSET_TYPES } from "@/lib/types";

/**
 * Every action here checks the session first (requireUser) and validates its input
 * on the server, whatever the browser already checked. Writes run as the signed-in
 * user, so Row Level Security has the final say on what they can touch.
 */

const UUID = z.uuid();
const GENERIC = "Something went wrong saving that. Please try again.";

export type SaveResult =
  | { ok: true; assetIds: string[] }
  | { ok: false; error: string; issues?: Record<string, DraftIssue[]> };

const batchSchema = z
  .object({
    fileName: z.string().trim().min(1).max(200),
    fileSha256: z.string().regex(/^[0-9a-f]{64}$/),
    format: z.enum(["cas", "broker-holdings", "broker-tradebook"]),
    statementDate: z.iso.date().nullable(),
  })
  .nullable();

/** Saves reviewed drafts from any of the three ways in: a form, a sentence or a statement. */
export async function saveDrafts(input: {
  source: RecordSource;
  drafts: Draft[];
  batch?: z.infer<typeof batchSchema>;
}): Promise<SaveResult> {
  await requireUser();
  const source = z.enum(["manual", "text", "statement"]).safeParse(input.source);
  const drafts = submittedDraftsSchema.safeParse(input.drafts);
  const batch = batchSchema.safeParse(input.batch ?? null);
  if (!source.success || !drafts.success || !batch.success) {
    return {
      ok: false,
      error: "Some of the values aren't in a form that can be saved. Check them and try again.",
    };
  }

  const today = todayInIndia();
  const included = (drafts.data as Draft[]).filter((d) => d.include).map(completeAmounts);
  if (included.length === 0) return { ok: false, error: "Tick at least one row to save." };

  const issues: Record<string, DraftIssue[]> = {};
  for (const d of included) {
    const found = checkDraft(d, today).filter((i) => i.level !== "check");
    if (found.length) issues[d.key] = found;
  }
  if (Object.keys(issues).length > 0) {
    return { ok: false, error: "Some rows still have missing or invalid values.", issues };
  }

  const items = await toSaveItems(included, today, source.data);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_investments", {
    p_source: source.data,
    p_batch: batch.data
      ? {
          file_name: batch.data.fileName,
          file_sha256: batch.data.fileSha256,
          statement_format: batch.data.format,
          statement_date: batch.data.statementDate,
        }
      : source.data === "text"
        ? { file_name: null, file_sha256: null, statement_format: "text", statement_date: today }
        : null,
    p_items: items,
  });

  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        error: error.message.includes("import_batches")
          ? "This statement has already been imported."
          : "Some of these transactions are already saved. Untick them and try again.",
      };
    }
    if (error.code === "PGRST202" || error.code === "42883") {
      return {
        ok: false,
        error:
          "The database isn't set up for investments yet. Run the Milestone 4 migration first.",
      };
    }
    return { ok: false, error: GENERIC };
  }

  refresh();
  const assetIds = ((data as { asset_ids?: string[] } | null)?.asset_ids ?? []).filter(Boolean);
  return { ok: true, assetIds };
}

// ---------------------------------------------------------------------------------
// Statement upload: read in memory, never stored
// ---------------------------------------------------------------------------------

export type StatementResult =
  | {
      ok: true;
      fileName: string;
      fileSha256: string;
      format: StatementFormat;
      label: string;
      statementDate: string | null;
      warnings: string[];
      drafts: Draft[];
    }
  | { ok: false; error: string; needsPassword?: boolean };

const MAX_BYTES = 10 * 1024 * 1024;

export async function readStatement(formData: FormData): Promise<StatementResult> {
  await requireUser();
  const file = formData.get("file");
  const password = String(formData.get("password") ?? "");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, error: "Choose a PDF statement to upload." };
  if (file.size > MAX_BYTES)
    return { ok: false, error: "That file is over 10 MB. Statements are usually far smaller." };

  const bytes = new Uint8Array(await file.arrayBuffer());
  // Check the file really is a PDF, whatever its name says
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") {
    return { ok: false, error: "That isn't a PDF. Upload the statement as a PDF file." };
  }

  const fileSha256 = await sha256Hex(bytes);
  const earlier = await findImportByFile(fileSha256);
  if (earlier) {
    const on = new Date(earlier.created_at).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    return {
      ok: false,
      error: `You imported this statement on ${on}. It won't be imported twice.`,
    };
  }

  const read = await readPdf(bytes, password);
  if (!read.ok) {
    const messages = {
      "password-needed":
        "This statement is password-protected. Enter its password (for a CAS it's usually your PAN, in capitals).",
      "password-wrong": "That password didn't open the statement. Check it and try again.",
      "no-text":
        "This PDF has no readable text, so it's probably a scan or a photo. Scanned statements aren't supported yet: download the original PDF from your broker or CAMS/KFintech instead.",
      "too-long":
        "This statement is too long to read here (over 60 pages). Download a shorter period.",
      unreadable: "This PDF couldn't be read. It may be damaged, or not a statement.",
    } as const;
    return {
      ok: false,
      error: messages[read.reason],
      needsPassword: read.reason === "password-needed" || read.reason === "password-wrong",
    };
  }

  const today = todayInIndia();
  const parsed = parseStatement(read.lines, today);
  if (!parsed) {
    return {
      ok: false,
      error:
        "This statement's layout isn't one we can read yet. Supported: CAMS/KFintech consolidated account statements, and broker holdings or transaction statements laid out as tables.",
    };
  }

  const drafts = await markDuplicates(parsed.drafts, await getSavedFingerprints());
  return {
    ok: true,
    fileName: file.name.slice(0, 200) || "statement.pdf",
    fileSha256,
    format: parsed.format,
    label: parsed.label,
    statementDate: parsed.statementDate,
    warnings: parsed.warnings,
    drafts,
  };
}

/** Saved fingerprints, so drafts read in the browser (from text) can be checked for duplicates. */
export async function checkDuplicates(drafts: Draft[]): Promise<Draft[]> {
  await requireUser();
  const parsed = submittedDraftsSchema.safeParse(drafts);
  if (!parsed.success) return drafts;
  return markDuplicates(parsed.data as Draft[], await getSavedFingerprints());
}

// ---------------------------------------------------------------------------------
// One investment
// ---------------------------------------------------------------------------------

export type ActionResult =
  { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };

const money = z.number().finite().min(0).max(1e13);
const detailsSchema = z.object({
  name: z.string().trim().min(1, "Add a name.").max(120),
  assetType: z.enum(ASSET_TYPES),
  symbol: z.string().trim().max(40).nullable(),
  isin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/, "An ISIN is 12 characters, like INE002A01018.")
    .nullable(),
  schemeCode: z.string().trim().max(20).nullable(),
  folio: z.string().trim().max(40).nullable(),
  currentPrice: money.nullable(),
  priceAsOf: z.iso.date().nullable(),
  interestRate: z.number().min(0).max(100).nullable(),
  maturityDate: z.iso.date().nullable(),
  notes: z.string().trim().max(1000).nullable(),
});

export type InvestmentDetails = z.infer<typeof detailsSchema>;

export async function updateInvestment(
  id: string,
  input: InvestmentDetails,
): Promise<ActionResult> {
  await requireUser();
  if (!UUID.safeParse(id).success) return { ok: false, error: "This investment doesn't exist." };
  const parsed = detailsSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { ok: false, error: "Check the highlighted fields.", fieldErrors };
  }
  const d = parsed.data;
  const today = todayInIndia();
  if ((d.currentPrice === null) !== (d.priceAsOf === null)) {
    return {
      ok: false,
      error: "Add both the current price and its date, or neither.",
      fieldErrors: { priceAsOf: "Add the date of this price." },
    };
  }
  if (d.priceAsOf && d.priceAsOf > today) {
    return {
      ok: false,
      error: "The price date can't be in the future.",
      fieldErrors: { priceAsOf: "The price date can't be in the future." },
    };
  }

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("assets")
    .update(
      {
        name: d.name,
        asset_type: d.assetType,
        symbol: d.symbol?.toUpperCase() || null,
        isin: d.isin || null,
        scheme_code: d.schemeCode || null,
        folio: d.folio || null,
        identity_key: identityKey({ ...d, schemeCode: d.schemeCode }),
        current_price: d.currentPrice,
        price_as_of: d.priceAsOf,
        price_source: d.currentPrice === null ? null : "manual",
        interest_rate: d.interestRate,
        maturity_date: d.maturityDate,
        notes: d.notes || null,
      },
      { count: "exact" },
    )
    .eq("id", id);
  if (error) {
    if (error.code === "23505")
      return { ok: false, error: "You already have another investment with this name or symbol." };
    return { ok: false, error: GENERIC };
  }
  if (count === 0) return { ok: false, error: "This investment doesn't exist." };
  refresh();
  return { ok: true };
}

export async function deleteInvestment(id: string): Promise<ActionResult> {
  await requireUser();
  if (!UUID.safeParse(id).success) return { ok: false, error: "This investment doesn't exist." };
  const supabase = await createClient();
  // Its transactions go with it (ON DELETE CASCADE)
  const { error, count } = await supabase.from("assets").delete({ count: "exact" }).eq("id", id);
  if (error) return { ok: false, error: GENERIC };
  if (count === 0) return { ok: false, error: "This investment doesn't exist." };
  refresh();
  return { ok: true };
}

const transactionSchema = z.object({
  kind: z.enum(["buy", "sell", "dividend"]),
  tradeDate: z.iso.date({ error: "Enter a valid date." }),
  quantity: z.number().finite().positive("The quantity must be more than 0.").max(1e12).nullable(),
  price: money.nullable(),
  amount: money.nullable(),
  fees: money,
});

export type NewTransaction = z.infer<typeof transactionSchema>;

export async function addTransaction(
  assetId: string,
  input: NewTransaction,
): Promise<ActionResult> {
  await requireUser();
  if (!UUID.safeParse(assetId).success)
    return { ok: false, error: "This investment doesn't exist." };
  const parsed = transactionSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { ok: false, error: "Check the highlighted fields.", fieldErrors };
  }
  const t = parsed.data;
  if (t.tradeDate > todayInIndia()) {
    return {
      ok: false,
      error: "The date can't be in the future.",
      fieldErrors: { tradeDate: "The date can't be in the future." },
    };
  }

  const supabase = await createClient();
  const { data: a, error: aError } = await supabase
    .from("assets")
    .select("asset_type, name, symbol, isin, scheme_code, folio, identity_key")
    .eq("id", assetId)
    .maybeSingle();
  if (aError) return { ok: false, error: GENERIC };
  if (!a) return { ok: false, error: "This investment doesn't exist." };

  const draft = completeAmounts({
    key: "manual",
    include: true,
    assetType: a.asset_type,
    name: a.name,
    symbol: a.symbol,
    isin: a.isin,
    schemeCode: a.scheme_code,
    folio: a.folio,
    kind: t.kind,
    tradeDate: t.tradeDate,
    quantity: t.kind === "dividend" ? null : t.quantity,
    price: t.kind === "dividend" ? null : t.price,
    amount: t.amount,
    fees: t.fees,
    currentPrice: null,
    priceAsOf: null,
    interestRate: null,
    maturityDate: null,
    notes: null,
    description: null,
    flags: [],
    duplicate: null,
    occurrence: 1,
  });
  const blocking = checkDraft(draft, todayInIndia()).filter(
    (i) => i.level !== "check" && i.field !== "currentPrice",
  );
  if (isBlocking(blocking)) {
    const fieldErrors: Record<string, string> = {};
    for (const i of blocking) fieldErrors[i.field] ??= i.message;
    return { ok: false, error: "Check the highlighted fields.", fieldErrors };
  }

  // A sale can't be for more units than were held on its date
  if (draft.kind === "sell") {
    const current = await getInvestment(assetId);
    if (!current) return { ok: false, error: "This investment doesn't exist." };
    const before = current.transactions.filter((tx) => tx.trade_date <= draft.tradeDate!);
    const held = buildPosition(current.asset, before).quantity;
    if (draft.quantity! - held > 1e-8) {
      const units = held.toLocaleString("en-IN", { maximumFractionDigits: 8 });
      return {
        ok: false,
        error: `You held ${units} on that date, so you can't sell ${draft.quantity!.toLocaleString("en-IN")}.`,
        fieldErrors: { quantity: `At most ${units} on this date.` },
      };
    }
  }

  const { error } = await supabase.from("transactions").insert({
    asset_id: assetId,
    kind: draft.kind,
    trade_date: draft.tradeDate,
    quantity: draft.quantity,
    price: draft.price,
    amount: draft.amount,
    fees: draft.fees,
    source: "manual",
    fingerprint: await draftFingerprint({ ...draft, symbol: a.symbol }),
  });
  if (error) return { ok: false, error: GENERIC };
  refresh();
  return { ok: true };
}

export async function deleteTransaction(id: string): Promise<ActionResult> {
  await requireUser();
  if (!UUID.safeParse(id).success) return { ok: false, error: "This transaction doesn't exist." };
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("transactions")
    .delete({ count: "exact" })
    .eq("id", id);
  if (error) return { ok: false, error: GENERIC };
  if (count === 0) return { ok: false, error: "This transaction doesn't exist." };
  refresh();
  return { ok: true };
}

/**
 * Undoes an import: removes the transactions it added and its history entry, and any
 * investment left with no transactions at all (one the import itself created).
 */
export async function undoImport(batchId: string): Promise<ActionResult> {
  await requireUser();
  if (!UUID.safeParse(batchId).success) return { ok: false, error: "This import doesn't exist." };
  const supabase = await createClient();
  // Read in full: a list cut off at Supabase's row limit would decide wrongly below
  const { data: rows, error: readError } = await readAll((from, to) =>
    supabase
      .from("transactions")
      .select("id, asset_id")
      .eq("import_batch_id", batchId)
      .order("id")
      .range(from, to),
  );
  if (readError) return { ok: false, error: GENERIC };
  const assetIds = [...new Set(rows.map((r) => r.asset_id as string))];

  const { error: txError } = await supabase
    .from("transactions")
    .delete()
    .eq("import_batch_id", batchId);
  if (txError) return { ok: false, error: GENERIC };
  const { error: batchError } = await supabase.from("import_batches").delete().eq("id", batchId);
  if (batchError) return { ok: false, error: GENERIC };

  if (assetIds.length > 0) {
    const { data: still, error: stillError } = await readAll((from, to) =>
      supabase
        .from("transactions")
        .select("id, asset_id")
        .in("asset_id", assetIds)
        .order("id")
        .range(from, to),
    );
    // If it can't be read in full, keep every asset rather than risk deleting one in use
    if (stillError) {
      refresh();
      return { ok: true };
    }
    const kept = new Set(still.map((r) => r.asset_id as string));
    const empty = assetIds.filter((id) => !kept.has(id));
    if (empty.length > 0) await supabase.from("assets").delete().in("id", empty);
  }
  refresh();
  return { ok: true };
}
