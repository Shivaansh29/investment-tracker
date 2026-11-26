import type { Holding } from "./types";

/**
 * Illustrative portfolio used until real data comes from the database.
 * Prices are approximate examples, not live quotes.
 */
export const SAMPLE_HOLDINGS: Holding[] = [
  {
    id: "1",
    assetType: "stock",
    name: "Reliance Industries",
    symbol: "RELIANCE.NS",
    quantity: 20,
    avgBuyPrice: 2450,
    currentPrice: 2890,
    buyDate: "2023-06-12",
  },
  {
    id: "2",
    assetType: "stock",
    name: "Tata Consultancy Services",
    symbol: "TCS.NS",
    quantity: 8,
    avgBuyPrice: 3950,
    currentPrice: 3620,
    buyDate: "2024-01-08",
  },
  {
    id: "3",
    assetType: "stock",
    name: "HDFC Bank",
    symbol: "HDFCBANK.NS",
    quantity: 30,
    avgBuyPrice: 1520,
    currentPrice: 1710,
    buyDate: "2023-09-21",
  },
  {
    id: "4",
    assetType: "stock",
    name: "Infosys",
    symbol: "INFY.NS",
    quantity: 25,
    avgBuyPrice: 1680,
    currentPrice: 1540,
    buyDate: "2024-07-02",
  },
  {
    id: "5",
    assetType: "mutual_fund",
    name: "Parag Parikh Flexi Cap Fund",
    symbol: "122639",
    quantity: 1450.32,
    avgBuyPrice: 62.4,
    currentPrice: 84.1,
    buyDate: "2022-11-15",
  },
  {
    id: "6",
    assetType: "mutual_fund",
    name: "Nippon India Small Cap Fund",
    symbol: "118778",
    quantity: 520.5,
    avgBuyPrice: 118.2,
    currentPrice: 165.75,
    buyDate: "2023-03-10",
  },
  {
    id: "7",
    assetType: "mutual_fund",
    name: "UTI Nifty 50 Index Fund",
    symbol: "120716",
    quantity: 610.8,
    avgBuyPrice: 138.5,
    currentPrice: 162.3,
    buyDate: "2023-08-01",
  },
  {
    id: "8",
    assetType: "etf",
    name: "Nippon India ETF Nifty BeES",
    symbol: "NIFTYBEES.NS",
    quantity: 150,
    avgBuyPrice: 235,
    currentPrice: 268,
    buyDate: "2024-02-19",
  },
  {
    id: "9",
    assetType: "gold",
    name: "Nippon India ETF Gold BeES",
    symbol: "GOLDBEES.NS",
    quantity: 400,
    avgBuyPrice: 52.3,
    currentPrice: 74.6,
    buyDate: "2023-05-04",
  },
  {
    id: "10",
    assetType: "fd",
    name: "SBI Fixed Deposit (7.1%)",
    symbol: null,
    quantity: 1,
    avgBuyPrice: 100000,
    currentPrice: 110650,
    buyDate: "2024-04-01",
  },
];

/**
 * The date the sample prices stand for. Holding periods and yearly returns are
 * worked out to this date (not today), so they stay the same on every visit;
 * live prices will bring their own date. It fits the prices: the 7.1% fixed
 * deposit above has grown from ₹1,00,000 to ₹1,10,650 by then, about 7% a year.
 */
export const SAMPLE_PRICES_AS_OF = "2025-09-30";
