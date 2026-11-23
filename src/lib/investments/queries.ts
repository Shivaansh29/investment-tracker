import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  ASSET_COLUMNS,
  IMPORT_BATCH_COLUMNS,
  TRANSACTION_COLUMNS,
  type AssetRow,
  type ImportBatchRow,
  type TransactionRow,
} from "./model";
import { buildPositions, type Position } from "./positions";

/**
 * Reads for the signed-in user. Every query runs with the user's own session, so
 * Row Level Security decides what comes back: there is no "where user_id = ..."
 * to forget, and no way to ask for someone else's rows.
 */

/** Numeric columns arrive as numbers or strings depending on size; make them numbers. */
function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function asset(row: Record<string, unknown>): AssetRow {
  return {
    ...(row as AssetRow),
    current_price: toNumber(row.current_price),
    interest_rate: toNumber(row.interest_rate),
  };
}

function transaction(row: Record<string, unknown>): TransactionRow {
  return {
    ...(row as TransactionRow),
    quantity: toNumber(row.quantity),
    price: toNumber(row.price),
    amount: toNumber(row.amount) ?? 0,
    fees: toNumber(row.fees) ?? 0,
  };
}

/**
 * Supabase's API returns at most 1,000 rows per request (its default "max rows"),
 * and says nothing when it stops there. A CAS with years of SIPs passes that easily,
 * so every list that must be complete is read in pages until a short page comes back.
 * The query must have a stable order, or rows could repeat or go missing across pages.
 */
export const PAGE_SIZE = 1000;

type PageResult<T> = PromiseLike<{
  data: T[] | null;
  error: { code?: string; message: string } | null;
}>;

export async function readAll<T>(
  page: (from: number, to: number) => PageResult<T>,
): Promise<{ data: T[]; error: { code?: string; message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) return { data: rows, error };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return { data: rows, error: null };
  }
}

/** The investment tables don't exist yet: the Milestone 4 migration hasn't been run. */
export class SetupNeededError extends Error {
  constructor() {
    super("The investments tables haven't been created yet.");
    this.name = "SetupNeededError";
  }
}

/** PostgREST reports a missing table as PGRST205. */
function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === "PGRST205" || error?.code === "42P01";
}

export type Portfolio = {
  assets: AssetRow[];
  transactions: TransactionRow[];
  positions: Position[];
};

export async function getPortfolio(): Promise<Portfolio> {
  const supabase = await createClient();
  const [assets, transactions] = await Promise.all([
    readAll((from, to) =>
      supabase.from("assets").select(ASSET_COLUMNS).order("name").order("id").range(from, to),
    ),
    readAll((from, to) =>
      supabase
        .from("transactions")
        .select(TRANSACTION_COLUMNS)
        .order("trade_date")
        .order("id")
        .range(from, to),
    ),
  ]);
  if (isMissingTable(assets.error)) throw new SetupNeededError();
  if (assets.error) throw new Error(`Couldn't load investments: ${assets.error.message}`);
  if (transactions.error)
    throw new Error(`Couldn't load transactions: ${transactions.error.message}`);
  const a = assets.data.map(asset);
  const t = transactions.data.map(transaction);
  return { assets: a, transactions: t, positions: buildPositions(a, t) };
}

export async function getInvestment(
  id: string,
): Promise<{ asset: AssetRow; transactions: TransactionRow[] } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const [a, t] = await Promise.all([
    supabase.from("assets").select(ASSET_COLUMNS).eq("id", id).maybeSingle(),
    readAll((from, to) =>
      supabase
        .from("transactions")
        .select(TRANSACTION_COLUMNS)
        .eq("asset_id", id)
        .order("trade_date")
        .order("id")
        .range(from, to),
    ),
  ]);
  if (a.error) throw new Error(`Couldn't load the investment: ${a.error.message}`);
  if (!a.data) return null;
  if (t.error) throw new Error(`Couldn't load its transactions: ${t.error.message}`);
  return { asset: asset(a.data), transactions: t.data.map(transaction) };
}

export async function getImportHistory(limit = 20): Promise<ImportBatchRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("import_batches")
    .select(IMPORT_BATCH_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Couldn't load import history: ${error.message}`);
  return (data ?? []) as ImportBatchRow[];
}

/** Fingerprints of every saved transaction, for spotting duplicates in a review. */
export async function getSavedFingerprints(): Promise<Set<string>> {
  const supabase = await createClient();
  const { data, error } = await readAll((from, to) =>
    supabase
      .from("transactions")
      .select("id, fingerprint")
      .not("fingerprint", "is", null)
      .order("id")
      .range(from, to),
  );
  if (error) throw new Error(`Couldn't check for duplicates: ${error.message}`);
  return new Set(data.map((r) => r.fingerprint as string));
}

/** The import of this exact file, if it was imported before. */
export async function findImportByFile(sha256: string): Promise<ImportBatchRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("import_batches")
    .select(IMPORT_BATCH_COLUMNS)
    .eq("file_sha256", sha256)
    .maybeSingle();
  if (error) throw new Error(`Couldn't check earlier imports: ${error.message}`);
  return (data as ImportBatchRow | null) ?? null;
}
