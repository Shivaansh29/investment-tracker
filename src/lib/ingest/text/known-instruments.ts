import type { AssetType } from "@/lib/types";

/**
 * A short list of widely held Indian instruments, so "Reliance" can be filled in
 * as "Reliance Industries (RELIANCE)". Anything not listed keeps the name the user
 * typed and no symbol. Suggestions are always marked for the user to check.
 */
export type KnownInstrument = {
  /** Lower-case words that name it in a sentence, longest first. */
  aliases: string[];
  name: string;
  symbol: string;
  assetType: AssetType;
};

export const KNOWN_INSTRUMENTS: KnownInstrument[] = [
  {
    aliases: ["reliance industries", "reliance"],
    name: "Reliance Industries",
    symbol: "RELIANCE",
    assetType: "stock",
  },
  {
    aliases: ["tata consultancy services", "tata consultancy", "tcs"],
    name: "Tata Consultancy Services",
    symbol: "TCS",
    assetType: "stock",
  },
  { aliases: ["infosys", "infy"], name: "Infosys", symbol: "INFY", assetType: "stock" },
  { aliases: ["hdfc bank"], name: "HDFC Bank", symbol: "HDFCBANK", assetType: "stock" },
  { aliases: ["icici bank"], name: "ICICI Bank", symbol: "ICICIBANK", assetType: "stock" },
  {
    aliases: ["state bank of india", "sbin"],
    name: "State Bank of India",
    symbol: "SBIN",
    assetType: "stock",
  },
  { aliases: ["itc"], name: "ITC", symbol: "ITC", assetType: "stock" },
  { aliases: ["wipro"], name: "Wipro", symbol: "WIPRO", assetType: "stock" },
  {
    aliases: ["hindustan unilever", "hul"],
    name: "Hindustan Unilever",
    symbol: "HINDUNILVR",
    assetType: "stock",
  },
  {
    aliases: ["bharti airtel", "airtel"],
    name: "Bharti Airtel",
    symbol: "BHARTIARTL",
    assetType: "stock",
  },
  {
    aliases: ["larsen & toubro", "larsen and toubro", "l&t"],
    name: "Larsen & Toubro",
    symbol: "LT",
    assetType: "stock",
  },
  { aliases: ["axis bank"], name: "Axis Bank", symbol: "AXISBANK", assetType: "stock" },
  {
    aliases: ["kotak mahindra bank", "kotak bank"],
    name: "Kotak Mahindra Bank",
    symbol: "KOTAKBANK",
    assetType: "stock",
  },
  { aliases: ["tata motors"], name: "Tata Motors", symbol: "TATAMOTORS", assetType: "stock" },
  {
    aliases: ["maruti suzuki", "maruti"],
    name: "Maruti Suzuki",
    symbol: "MARUTI",
    assetType: "stock",
  },
  { aliases: ["asian paints"], name: "Asian Paints", symbol: "ASIANPAINT", assetType: "stock" },
  { aliases: ["bajaj finance"], name: "Bajaj Finance", symbol: "BAJFINANCE", assetType: "stock" },
  {
    aliases: ["hcl technologies", "hcl tech"],
    name: "HCL Technologies",
    symbol: "HCLTECH",
    assetType: "stock",
  },
  {
    aliases: ["niftybees", "nifty bees", "nifty beES"],
    name: "Nippon India ETF Nifty BeES",
    symbol: "NIFTYBEES",
    assetType: "etf",
  },
  {
    aliases: ["goldbees", "gold bees"],
    name: "Nippon India ETF Gold BeES",
    symbol: "GOLDBEES",
    assetType: "gold",
  },
  { aliases: ["bitcoin", "btc"], name: "Bitcoin", symbol: "BTC", assetType: "crypto" },
  { aliases: ["ethereum", "ether", "eth"], name: "Ethereum", symbol: "ETH", assetType: "crypto" },
  { aliases: ["solana", "sol"], name: "Solana", symbol: "SOL", assetType: "crypto" },
];

/** The listed instrument whose alias matches `text` exactly (case-insensitive). */
export function findKnownInstrument(text: string): KnownInstrument | undefined {
  const t = text.trim().toLowerCase();
  return KNOWN_INSTRUMENTS.find((k) => k.aliases.some((a) => a.toLowerCase() === t));
}
