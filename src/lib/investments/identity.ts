import type { AssetType } from "@/lib/types";
import type { TransactionKind } from "./model";

/**
 * How the app recognises "the same investment" and "the same transaction".
 *
 * identity key: the most specific identifier available, normalised, so a re-import
 * updates the asset already saved instead of creating a second one. A mutual fund
 * held in two folios is two positions, so the folio is part of its key.
 *
 * fingerprint: a SHA-256 of what defines a transaction. Two transactions with the
 * same fingerprint are almost certainly the same one entered twice.
 */

export type AssetIdentity = {
  assetType: AssetType;
  name: string;
  symbol?: string | null;
  isin?: string | null;
  schemeCode?: string | null;
  folio?: string | null;
};

/** Lower case, punctuation removed, single spaces: "HDFC Bank Ltd." → "hdfc bank ltd". */
export function normaliseName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function identityKey(a: AssetIdentity): string {
  const folio = a.folio?.trim() ? `|folio:${a.folio.trim().replace(/\s+/g, "")}` : "";
  if (a.isin?.trim()) return `isin:${a.isin.trim().toUpperCase()}${folio}`;
  if (a.schemeCode?.trim()) return `scheme:${a.schemeCode.trim()}${folio}`;
  if (a.symbol?.trim()) return `${a.assetType}:symbol:${a.symbol.trim().toUpperCase()}`;
  return `${a.assetType}:name:${normaliseName(a.name)}${folio}`;
}

export type FingerprintInput = {
  identityKey: string;
  kind: TransactionKind;
  tradeDate: string;
  quantity: number | null;
  price: number | null;
  amount: number;
  /** Which of several identical rows in one import this is; 1 for the first. */
  occurrence?: number;
};

/** The canonical text that is hashed: fixed decimals so 10 and 10.0 match. */
export function fingerprintText(t: FingerprintInput): string {
  return [
    t.identityKey,
    t.kind,
    t.tradeDate,
    t.quantity === null ? "-" : t.quantity.toFixed(8),
    t.price === null ? "-" : t.price.toFixed(4),
    t.amount.toFixed(2),
    // Only repeats get a suffix, so a single row's fingerprint never changes
    ...(t.occurrence && t.occurrence > 1 ? [`#${t.occurrence}`] : []),
  ].join("|");
}

/** SHA-256 hex of the transaction's canonical text. Works in the browser and on the server. */
export async function fingerprint(t: FingerprintInput): Promise<string> {
  const bytes = new TextEncoder().encode(fingerprintText(t));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** SHA-256 hex of a whole file, for spotting a statement imported before. */
export async function sha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const view = data instanceof Uint8Array ? data : new Uint8Array(data);
  const digest = await crypto.subtle.digest("SHA-256", view as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
