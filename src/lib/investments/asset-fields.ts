import type { AssetType } from "@/lib/types";

/**
 * The wording of the investment form for each asset type: what the name, the
 * identifier, the quantity and the prices are called for a fund versus a share.
 */
export type AssetFieldCopy = {
  name: string;
  namePlaceholder: string;
  /** Which identifier field to show, if any. */
  idField: "symbol" | "schemeCode" | null;
  idLabel?: string;
  idPlaceholder?: string;
  quantity: string;
  price: string;
  currentPrice: string;
  tradeDate: string;
};

export const ASSET_FIELD_COPY: Record<AssetType, AssetFieldCopy> = {
  stock: {
    name: "Company",
    namePlaceholder: "e.g. Reliance Industries",
    idField: "symbol",
    idLabel: "NSE or BSE symbol (optional)",
    idPlaceholder: "e.g. RELIANCE",
    quantity: "Number of shares",
    price: "Average price paid per share (₹)",
    currentPrice: "Current price per share (₹)",
    tradeDate: "Date bought",
  },
  mutual_fund: {
    name: "Fund name",
    namePlaceholder: "e.g. Parag Parikh Flexi Cap Fund – Direct Growth",
    idField: "schemeCode",
    idLabel: "AMFI scheme code (optional)",
    idPlaceholder: "e.g. 122639",
    quantity: "Units",
    price: "Average NAV paid (₹)",
    currentPrice: "Current NAV (₹)",
    tradeDate: "Date invested",
  },
  etf: {
    name: "ETF name",
    namePlaceholder: "e.g. Nippon India ETF Nifty BeES",
    idField: "symbol",
    idLabel: "Symbol (optional)",
    idPlaceholder: "e.g. NIFTYBEES",
    quantity: "Units",
    price: "Average price paid per unit (₹)",
    currentPrice: "Current price per unit (₹)",
    tradeDate: "Date bought",
  },
  fd: {
    name: "Bank and deposit",
    namePlaceholder: "e.g. SBI 3-year fixed deposit",
    idField: null,
    quantity: "",
    price: "Amount deposited (₹)",
    currentPrice: "Current value (₹)",
    tradeDate: "Date deposited",
  },
  gold: {
    name: "Gold investment",
    namePlaceholder: "e.g. Sovereign Gold Bond 2023-24, or physical gold",
    idField: "symbol",
    idLabel: "Symbol (optional)",
    idPlaceholder: "e.g. GOLDBEES or SGBDEC31",
    quantity: "Grams or units",
    price: "Average price paid per gram or unit (₹)",
    currentPrice: "Current price per gram or unit (₹)",
    tradeDate: "Date bought",
  },
  crypto: {
    name: "Coin",
    namePlaceholder: "e.g. Bitcoin",
    idField: "symbol",
    idLabel: "Symbol (optional)",
    idPlaceholder: "e.g. BTC",
    quantity: "Quantity",
    price: "Average price paid per coin (₹)",
    currentPrice: "Current price per coin (₹)",
    tradeDate: "Date bought",
  },
  other: {
    name: "Investment name",
    namePlaceholder: "e.g. Unlisted shares, a bond, a PPF account",
    idField: "symbol",
    idLabel: "Identifier (optional)",
    idPlaceholder: "Any code you use for it",
    quantity: "Quantity",
    price: "Average price paid per unit (₹)",
    currentPrice: "Current price per unit (₹)",
    tradeDate: "Date bought",
  },
};
