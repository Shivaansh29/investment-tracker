import type { AssetType } from "@/lib/types";

/**
 * The shapes of saved records, as the database returns them (snake_case columns).
 * See supabase/migrations/20261123120000_investments.sql.
 */

export type TransactionKind = "buy" | "sell" | "dividend";
export type RecordSource = "manual" | "text" | "statement";
export type PriceSource = "manual" | "statement";

export type AssetRow = {
  id: string;
  asset_type: AssetType;
  name: string;
  symbol: string | null;
  isin: string | null;
  scheme_code: string | null;
  folio: string | null;
  identity_key: string;
  current_price: number | null;
  price_as_of: string | null;
  price_source: PriceSource | null;
  interest_rate: number | null;
  maturity_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type TransactionRow = {
  id: string;
  asset_id: string;
  kind: TransactionKind;
  trade_date: string;
  quantity: number | null;
  price: number | null;
  amount: number;
  fees: number;
  source: RecordSource;
  import_batch_id: string | null;
  fingerprint: string | null;
  description: string | null;
  notes: string | null;
  created_at: string;
};

export type ImportBatchRow = {
  id: string;
  source: "statement" | "text";
  file_name: string | null;
  file_sha256: string | null;
  statement_format: string | null;
  statement_date: string | null;
  record_count: number;
  created_at: string;
};

export const ASSET_COLUMNS =
  "id, asset_type, name, symbol, isin, scheme_code, folio, identity_key, current_price, price_as_of, price_source, interest_rate, maturity_date, notes, created_at, updated_at";
export const TRANSACTION_COLUMNS =
  "id, asset_id, kind, trade_date, quantity, price, amount, fees, source, import_batch_id, fingerprint, description, notes, created_at";
export const IMPORT_BATCH_COLUMNS =
  "id, source, file_name, file_sha256, statement_format, statement_date, record_count, created_at";
