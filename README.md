# RentMind

[![CI](https://github.com/A1rlay/rentmint/actions/workflows/ci.yml/badge.svg)](https://github.com/A1rlay/rentmint/actions/workflows/ci.yml)

Web app for small owners who collect recurring payments: rent, car financing or land lots.
It tracks who owes what, sends each customer a private portal link, and issues PDF receipts.
The interface is in Spanish (es-MX).

**Live:** [rentmint.vercel.app](https://rentmint.vercel.app)

![RentMind home page: a dashboard card with payments collected and due, and a customer's private balance page](docs/images/home.webp)

## What it does

RentMind gives the owner one list for the day: who to collect from, how much, and whether they already paid.
Customers have no account; each one gets a private link to a portal where they see what they owe, where to pay,
and can report a payment.

- **Cobranza:** the home screen, in order: payments to confirm, overdue, due today, due in the next 7 days, later.
  Each row has **Recordar** (WhatsApp reminder) and **Registrar pago**.
- **One payment sheet for every plan:** rent, car financing or land lots, with partial payments and a late fee that can be waived.
- **Customers:** a directory to search, filter and group, and one customer page with **Actividad** (notes and history together).
- **Payment plans:** open-ended rent or fixed-term financing, with installments and a calendar.
- **Customer portal:** opened with a private link, no account needed. It shows the balance and the payment list,
  **Cómo pagarme** (bank, holder, CLABE) with Copiar, and **Ya pagué** to report a payment.
- **Receipts:** a PDF receipt for every settled payment, also from the portal.
- **Reports:** collected against expected per month, overdue by age, and one CSV of all payments.
- **Contracts and files:** leases and uploaded documents. A contract that ends within 60 days appears in Cobranza.
- **Groups and announcements:** post one notice to every customer in a building or unit.
- **One app, several business types:** the wording changes per vertical (tenant, client, lot) from a single file,
  [`lib/verticals.ts`](lib/verticals.ts).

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

`yarn db:migrate` must run before a new version is deployed.

Design notes are in [`docs/build`](docs/build).
