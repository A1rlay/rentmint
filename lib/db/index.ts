// Build-time guard: importing this module from a Client Component is a build
// error instead of a leak. Next resolves `server-only` itself — no package is
// installed (node_modules/next/dist/docs/01-app/02-guides/data-security.md).
import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

// This is the neon-http (stateless HTTP fetch) driver, not the pooled
// neon-serverless `Pool` (websocket) driver.
//
// IMPORTANT: `db.transaction(cb)` is NOT usable with this driver — it
// throws "No transactions support in neon-http driver" synchronously the
// moment it's called (see node_modules/drizzle-orm/neon-http/session.js).
// HTTP is stateless per request, so there's no connection to hold a
// BEGIN...COMMIT open across the multiple round trips an interactive
// callback-style transaction implies.
//
// What *does* work: `db.batch([...])`. It sends an array of already-built
// queries in one HTTP request, which neon's driver executes as a single
// real Postgres transaction (all-or-nothing) server-side. The catch is
// every query in the batch must be fully built up front — you cannot read
// a value produced by query N and use it in query N+1 within the same
// batch. Callers that need e.g. a child row's generated id in a parent
// row's insert must pre-generate that id (crypto.randomUUID()) instead of
// relying on `defaultRandom()` / `.returning()`. See
// `dal.ts`'s `tenants.createWithPhoto` / `updateWithPhoto` for the pattern.
//
// If a future multi-step write needs real interactive transactions
// (branching logic between statements, not just "all these or none"),
// switching to `drizzle-orm/neon-serverless` + `Pool` is the fix — but
// that's a real infra change (persistent websocket connections instead of
// one-shot HTTP fetches, pool sizing/lifecycle to manage, and it requires
// the Node.js runtime rather than Edge). Not done here; flagged for
// deliberate follow-up rather than silently changed.
const sql = neon(process.env.DATABASE_URL!);

export const db = drizzle(sql, { schema });

export * from "./schema";
