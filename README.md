# RentMind

[![CI](https://github.com/A1rlay/rentmint/actions/workflows/ci.yml/badge.svg)](https://github.com/A1rlay/rentmint/actions/workflows/ci.yml)

Web app for small owners who collect recurring payments: rent, car financing or land lots.
It tracks who owes what, sends each customer a private portal link, and issues PDF receipts.
The interface is in Spanish (es-MX).

**Live:** [rentmint.vercel.app](https://rentmint.vercel.app)

![RentMind home page: a dashboard card with payments collected and due, and a customer's private balance page](docs/images/home.webp)

## What it does

- **Customers and payment plans:** open-ended rent or fixed-term financing, with installments,
  payment history and a calendar.
- **Customer portal:** opened with a private link, no account needed.
- **Receipts and documents:** PDF receipts, leases and uploaded files.
- **Groups and announcements:** post one notice to every customer in a building or unit.
- **One app, several business types:** the wording changes per vertical (tenant, client, lot) from
  a single file, [`lib/verticals.ts`](lib/verticals.ts).
- **Audit log** of important changes, and CSV exports.

## Stack

Next.js 16 (App Router, Server Actions) · React 19 · TypeScript · PostgreSQL on Neon ·
Drizzle ORM · Better Auth · Zod · Tailwind CSS v4 · Vitest · Playwright

## Run it

Create `.env.local`:

| Variable | Use |
|---|---|
| `DATABASE_URL` | PostgreSQL connection |
| `DATABASE_URL_UNPOOLED` | Direct connection |
| `BETTER_AUTH_SECRET` | Secret that signs sessions |
| `NEXT_PUBLIC_APP_URL` | Public URL, for example `http://localhost:3000` |

```bash
yarn install
yarn db:migrate
yarn dev
yarn test
```

Design notes are in [`docs/build`](docs/build).
