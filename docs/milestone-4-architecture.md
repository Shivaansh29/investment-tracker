# Milestone 4: real investment data — architecture

Status: implemented on `redesign/immersive-fintech`. This document records the design and the
reasoning behind it.

## Goals

Let a signed-in user add investments three ways (a form, a sentence, a PDF statement), review
everything before it is saved, and see it reflected in the existing dashboard. Every record belongs
to exactly one user and no one else can read or change it.

## Starting point (audit)

- Supabase project: auth only. No investment tables existed (checked with a read-only REST probe).
- Auth: `@supabase/ssr` with cookie sessions, `proxy.ts` refreshing the session and guarding
  `/dashboard`, and `requireUser()` verifying the token on the server. Unchanged by this milestone.
- Only the publishable (anon) key is configured. No service-role key is used anywhere: every query
  runs as the signed-in user, so Row Level Security applies to all of them.
- Portfolio maths (`lib/portfolio.ts`, `lib/returns.ts`) work on a `Holding` list and are kept as
  they are. The new code produces that list from saved transactions.

## Holdings vs transactions

Transactions are the source of truth; holdings are derived from them.

- An **asset** is _what_ a user owns: a stock, a fund in a folio, an FD, a gold ETF. It carries
  the identifiers (symbol, ISIN, AMFI scheme code, folio), the latest known price and its date.
- A **transaction** is _what happened_: a buy (including each SIP instalment), a sell, or a
  dividend, with its date, quantity, price per unit, amount and fees.
- A **holding** (position) is computed in TypeScript from an asset's transactions with the
  average-cost method: units held, remaining cost, average buy price, realised gain from sells,
  dividends received, and the date the current position was first bought.

Why this shape: average cost, realised and unrealised gains, true XIRR (every buy and sell is a
dated cash flow) and a portfolio history chart all need dated transactions. Storing only a
snapshot ("10 shares at ₹1,450") would make all of those impossible later. Adding a manual holding
simply creates an asset and its first buy.

## Schema (`supabase/migrations/…_investments.sql`)

```
auth.users
  └── assets            one per instrument a user holds
        └── transactions   buys, sells, dividends (asset_id → assets, same owner enforced)
  └── import_batches    one per imported statement or text import (source tracking)
        └── transactions.import_batch_id (nullable)
```

- `assets`: `id`, `user_id`, `asset_type`, `name`, `symbol`, `isin`, `scheme_code`, `folio`,
  `identity_key` (normalised identifier, unique per user, so re-imports update the same asset),
  `current_price`, `price_as_of`, `price_source` (`manual` / `statement`), `interest_rate` and
  `maturity_date` (FDs), `notes`, timestamps.
- `transactions`: `id`, `user_id`, `asset_id`, `kind` (`buy` / `sell` / `dividend`), `trade_date`,
  `quantity`, `price`, `amount`, `fees`, `source` (`manual` / `text` / `statement`),
  `import_batch_id`, `fingerprint`, `description`, `notes`, `created_at`.
- `import_batches`: `id`, `user_id`, `source`, `file_name`, `file_sha256`, `statement_format`,
  `statement_date`, `record_count`, `created_at`. The PDF itself is never stored.

Integrity:

- `numeric` columns, not floating point: 8 decimals for units (fund units, crypto), 4 for prices,
  2 for rupee amounts.
- Check constraints: allowed kinds and asset types, positive quantities, non-negative prices and
  fees, buys and sells must have a quantity and price, dividends must not, valid ISIN format, text
  length limits, no future-dated or pre-1900 trades.
- Composite foreign keys `(asset_id, user_id)` and `(import_batch_id, user_id)` make it impossible
  to attach a transaction to someone else's asset or import, even with a guessed id.
- Unique `(user_id, identity_key)` on assets; unique `(user_id, file_sha256)` on imports (the same
  statement cannot be imported twice); unique `(user_id, fingerprint)` on statement transactions.

## Security

- RLS on all three tables: select, insert, update and delete only where
  `(select auth.uid()) = user_id`. `user_id` defaults to `auth.uid()`, and update policies also
  check the row stays the user's.
- Least privilege: `anon` gets nothing; `authenticated` gets only the operations the policies
  govern (no `TRUNCATE`, which ignores RLS). Import batches are insert-only (no updates).
- Writes that touch several tables (an asset and its first transaction, or a whole import) go
  through one `security invoker` database function, `save_investments`. It runs as the caller, so
  RLS still applies, and it is a single transaction: an import is saved completely or not at all.
- `supabase/tests/investments_rls_test.sql` creates two throwaway users inside a transaction,
  checks that neither can read, change, delete or attach to the other's data, then rolls back.

## Ingestion pipeline (all three methods share it)

```
form / sentence / PDF  →  drafts  →  validate + flag  →  editable review  →  confirm  →  save_investments
```

- A **draft** is an asset plus its transactions, with every field allowed to be missing, and a
  list of issues: _missing_ (must be filled in), _uncertain_ (guessed, please check) and
  _duplicate_ (already saved). Nothing is saved until the user confirms the review.
- Validation runs twice with the same zod schemas: in the browser for instant feedback, and in the
  server action before anything reaches the database.
- Missing values are never filled in. A holdings statement has no purchase dates, so the review asks
  for them instead of guessing.

### Natural-language input: no AI API

A rule-based parser (`lib/ingest/text`) reads sentences like _"I bought 10 Reliance shares at
₹1,450 each on 15 November 2026"_: action, quantity and unit, instrument, price per unit or total,
date (many Indian formats, plus "today"/"yesterday"), and asset-type hints (shares, units, SIP, FD,
grams, BTC). Indian number forms such as 1,00,000, 1.5 lakh and 2 cr are understood.

It runs in the browser, so the text never leaves the device until the user saves the reviewed
result. An LLM API would handle freer wording, but it would add a per-request cost, a
third-party processor for financial data, and output that still has to be validated. For the short
sentences this feature is for, the parser is enough; an optional, clearly disclosed AI fallback can
be added later behind a setting.

### PDF import: parsed locally, never stored

- Upload goes to a server action (10 MB limit, `%PDF` signature check). The file is read into
  memory, its SHA-256 is computed for duplicate detection, it is parsed with `unpdf` (PDF.js) with
  script evaluation disabled, and the bytes are discarded. Nothing is written to disk or storage and
  nothing is sent to a third party.
- Password-protected statements (CAMS/KFintech CAS PDFs are) can be opened with a password that
  is used once in memory and never stored or logged.
- Text is rebuilt into lines and columns from PDF.js positions, then each parser tries to recognise
  its layout:
  - **CAMS / KFintech consolidated account statement (CAS)**: schemes with ISIN, folio, every
    transaction (purchases, SIP instalments, redemptions), closing units, NAV and its date.
  - **Broker holdings statement** (Zerodha / Groww / Upstox style tables): symbol or name, ISIN,
    quantity, average price, last price.
  - **Broker transaction statement / tradebook** tables: date, symbol, buy or sell, quantity,
    price.
- Scanned (image-only) PDFs are detected and reported; OCR is a later extension. Unknown layouts
  are reported as unsupported rather than guessed at.

### Duplicates and validation

- Same statement: the SHA-256 is checked against `import_batches` before parsing results are shown.
- Same transaction: a fingerprint of asset identity, kind, date, quantity and price is compared with
  saved transactions and with the other rows of the same import. Matches are unticked in the review
  and labelled, and the database refuses duplicate statement rows.
- Dates are parsed only from unambiguous formats (Indian day-first order); numbers accept Indian
  grouping. Quantities and prices are range-checked, and a buy's amount is cross-checked against
  quantity × price.
- Import history lists each import with its file name, format, date and record count.

## Dashboard

- `/dashboard` reads the user's assets and transactions (RLS-scoped), derives positions, and passes
  the existing `DashboardView` real holdings. Returns are worked out to today's date in India, and
  XIRR uses the real dated cash flows.
- Investments without a current price are shown at cost and clearly marked; no prices are made up.
- New accounts see an empty state offering the three ways to add investments.
- The sample portfolio stays at `/demo` only.

## Pages

- `/dashboard` — real portfolio, or the empty state.
- `/investments/new` — manual form whose fields adapt to the asset type.
- `/investments/[id]` — one investment: position, transactions, add a buy or sell, edit, delete.
- `/import` — describe in words, or upload a statement; review; confirm; import history.
