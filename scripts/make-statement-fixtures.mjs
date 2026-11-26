// Builds synthetic, text-based statement PDFs for the PDF import tests.
// Usage: node scripts/make-statement-fixtures.mjs
//
// They imitate the layout of common Indian statements (a CAMS/KFintech consolidated
// account statement, a broker holdings statement and a broker tradebook) with made-up
// data. No real person's statement is used. Output: src/lib/ingest/pdf/__fixtures__/.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const OUT = new URL("../src/lib/ingest/pdf/__fixtures__/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const page = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>
  body { font: 10px Helvetica, Arial, sans-serif; margin: 28px; color: #111; }
  h1 { font-size: 15px; margin: 0 0 4px; } h2 { font-size: 11px; margin: 14px 0 4px; }
  table { border-collapse: collapse; width: 100%; margin: 6px 0; }
  td, th { padding: 3px 6px; text-align: left; } td.n, th.n { text-align: right; }
  .line { margin: 2px 0; }
</style></head><body>${body}</body></html>`;

const cas = page(`
  <h1>Consolidated Account Statement</h1>
  <div class="line">01-Apr-2022 To 30-Sep-2025</div>
  <div class="line">This statement is issued on behalf of the mutual funds for the period above.</div>
  <h2>Folio No: 12345678 / 90</h2>
  <div class="line">B205RG-Parag Parikh Flexi Cap Fund - Direct Plan Growth - ISIN: INF879O01027 (Advisor: DIRECT) Registrar : CAMS</div>
  <div class="line">Opening Unit Balance: 0.000</div>
  <table>
    <tr><th>Date</th><th>Transaction</th><th class="n">Amount (INR)</th><th class="n">Units</th><th class="n">NAV (INR)</th><th class="n">Unit Balance</th></tr>
    <tr><td>15-Nov-2022</td><td>Purchase - Systematic Investment</td><td class="n">50,000.00</td><td class="n">801.282</td><td class="n">62.4000</td><td class="n">801.282</td></tr>
    <tr><td>15-Nov-2022</td><td>*** Stamp Duty ***</td><td class="n">2.50</td><td class="n"></td><td class="n"></td><td class="n"></td></tr>
    <tr><td>15-Dec-2022</td><td>SIP Purchase - Instalment 2/120</td><td class="n">40,500.00</td><td class="n">649.038</td><td class="n">62.4000</td><td class="n">1,450.320</td></tr>
  </table>
  <div class="line">Closing Unit Balance: 1,450.320 NAV on 30-Sep-2025: INR 84.1000 Total Cost Value: 90,500.00 Market Value on 30-Sep-2025: INR 1,21,971.91</div>
  <h2>Folio No: 5544332 / 11</h2>
  <div class="line">UTI Nifty 50 Index Fund - Direct Plan - Growth - ISIN: INF789F01XA0 Registrar : KFINTECH</div>
  <div class="line">Opening Unit Balance: 100.000</div>
  <table>
    <tr><th>Date</th><th>Transaction</th><th class="n">Amount (INR)</th><th class="n">Units</th><th class="n">NAV (INR)</th><th class="n">Unit Balance</th></tr>
    <tr><td>01-Aug-2023</td><td>Purchase</td><td class="n">84,596.00</td><td class="n">610.800</td><td class="n">138.5000</td><td class="n">710.800</td></tr>
    <tr><td>12-Jun-2024</td><td>Redemption</td><td class="n">(15,600.00)</td><td class="n">(100.000)</td><td class="n">156.0000</td><td class="n">610.800</td></tr>
  </table>
  <div class="line">Closing Unit Balance: 610.800 NAV on 30-Sep-2025: INR 162.3000 Total Cost Value: 84,596.00 Market Value on 30-Sep-2025: INR 99,132.84</div>
`);

const holdings = page(`
  <h1>Zerodha Broking Ltd</h1>
  <div class="line">Equity Holdings Statement as on 30-09-2025</div>
  <div class="line">Client ID: AB1234</div>
  <table>
    <tr><th>Instrument</th><th>ISIN</th><th class="n">Qty.</th><th class="n">Avg. cost</th><th class="n">LTP</th><th class="n">Cur. val</th><th class="n">P&amp;L</th></tr>
    <tr><td>RELIANCE</td><td>INE002A01018</td><td class="n">20</td><td class="n">2,450.00</td><td class="n">2,890.00</td><td class="n">57,800.00</td><td class="n">8,800.00</td></tr>
    <tr><td>HDFCBANK</td><td>INE040A01034</td><td class="n">30</td><td class="n">1,520.00</td><td class="n">1,710.00</td><td class="n">51,300.00</td><td class="n">5,700.00</td></tr>
    <tr><td>NIFTYBEES</td><td>INF204KB14I2</td><td class="n">150</td><td class="n">235.00</td><td class="n">268.00</td><td class="n">40,200.00</td><td class="n">4,950.00</td></tr>
    <tr><td>Total</td><td></td><td class="n"></td><td class="n"></td><td class="n"></td><td class="n">1,49,300.00</td><td class="n">19,450.00</td></tr>
  </table>
`);

const tradebook = page(`
  <h1>Tradebook</h1>
  <div class="line">Equity trades from 01-01-2024 to 31-12-2024</div>
  <table>
    <tr><th>Trade date</th><th>Symbol</th><th>ISIN</th><th>Trade type</th><th class="n">Quantity</th><th class="n">Price</th></tr>
    <tr><td>08-01-2024</td><td>TCS</td><td>INE467B01029</td><td>buy</td><td class="n">8</td><td class="n">3,950.00</td></tr>
    <tr><td>02-07-2024</td><td>INFY</td><td>INE009A01021</td><td>buy</td><td class="n">25</td><td class="n">1,680.00</td></tr>
    <tr><td>02-07-2024</td><td>INFY</td><td>INE009A01021</td><td>buy</td><td class="n">25</td><td class="n">1,680.00</td></tr>
    <tr><td>15-11-2024</td><td>TCS</td><td>INE467B01029</td><td>sell</td><td class="n">3</td><td class="n">4,100.00</td></tr>
  </table>
`);

const browser = await chromium.launch();
for (const [name, html] of [
  ["cas-statement", cas],
  ["broker-holdings", holdings],
  ["broker-tradebook", tradebook],
]) {
  const p = await browser.newPage();
  await p.setContent(html);
  await p.pdf({ path: `${OUT}${name}.pdf`, format: "A4", printBackground: false });
  await p.close();
}
// A PDF with no text at all, like a scanned statement
const blank = await browser.newPage();
await blank.setContent(
  `<!doctype html><html><body><svg width="400" height="200"><rect width="400" height="200" fill="#ccc"/></svg></body></html>`,
);
await blank.pdf({ path: `${OUT}scanned-image-only.pdf`, format: "A4" });
await browser.close();
console.log("Wrote fixtures to", OUT);
