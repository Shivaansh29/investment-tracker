# Investment Tracker

> Track all your Indian investments (stocks, mutual funds, ETFs, FDs, gold) in one clean dashboard, with charts that show where your money is and how it's doing.

![CI](https://github.com/Shivaansh29/investment-tracker/actions/workflows/ci.yml/badge.svg)

**Live demo:** _coming soon_

## Features

- 🧪 Demo mode at `/demo`: the full dashboard on a sample portfolio, no account needed
- 🔐 Sign up and log in; your data is private to your account
- ➕ Add, edit, and delete holdings across asset types
- 📊 Dashboard with total invested, current value, and profit/loss
- 🍩 Allocation charts by asset type and by holding
- ₹ Indian number formatting (₹1,23,456.78)

## Tech stack

| Area               | Tools                                           |
| ------------------ | ----------------------------------------------- |
| Frontend           | Next.js (App Router), React, TypeScript         |
| Styling            | Tailwind CSS, shadcn/ui                         |
| Charts & motion    | Custom SVG/CSS and Canvas charts, Motion        |
| Backend & database | Supabase (PostgreSQL, Auth, Row Level Security) |
| Testing            | Vitest, Playwright                              |
| CI/CD              | GitHub Actions, Vercel                          |

## Getting started

```bash
git clone https://github.com/Shivaansh29/investment-tracker.git
cd investment-tracker
npm install
cp .env.example .env.local   # then fill in your Supabase keys
npm run dev
```

Open http://localhost:3000.

**Supabase setup:** create a free project at [supabase.com](https://supabase.com), copy its URL and
publishable key into `.env.local` (Connect → App Frameworks → Next.js), and under
Authentication → URL Configuration add `http://localhost:3000/**` to the Redirect URLs so
confirmation emails link back to your local app. Then, in the Supabase SQL Editor, run
`supabase/migrations/20261123120000_investments.sql` once to create the investment tables, and
optionally `supabase/tests/investments_rls_test.sql` to check that users can only reach their own
records (it rolls back, so it leaves nothing behind).

| Script              | What it does               |
| ------------------- | -------------------------- |
| `npm run dev`       | Start the dev server       |
| `npm run lint`      | Lint with ESLint           |
| `npm run typecheck` | Type-check with TypeScript |
| `npm test`          | Run unit tests (Vitest)    |
| `npm run format`    | Format code with Prettier  |

## Roadmap

- [x] Project setup, CI pipeline
- [x] Dashboard with charts (sample data)
- [x] Authentication (Supabase email + password, protected dashboard)
- [x] Investments backed by PostgreSQL: add by hand, describe in words, or import a CAS or
      broker statement PDF, with review, duplicate checks and import history
- [ ] Deploy to Vercel, demo account
- [ ] Live NSE/BSE and mutual fund prices
- [x] XIRR returns and money-put-in-over-time chart
