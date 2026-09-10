/**
 * Reconciles drizzle's migration ledger with a database whose schema is
 * already ahead of it.
 *
 * Why this exists: this project's databases were at some point advanced with
 * `drizzle-kit push`, which applies schema changes WITHOUT recording them in
 * `drizzle.__drizzle_migrations`. The result is a database whose schema is
 * current but whose ledger stops early, so the next `drizzle-kit migrate`
 * tries to replay already-applied migrations and fails on the first
 * conflicting statement.
 *
 * This script records the missing migrations as applied. It does NOT run any
 * DDL — it only writes ledger rows, and only for migrations you confirm are
 * already present in the schema.
 *
 * Usage:
 *   node scripts/reconcile-migrations.mjs            # report only
 *   node scripts/reconcile-migrations.mjs --write    # backfill the ledger
 *
 * Always run the report first and check that every migration it proposes to
 * mark as applied really is reflected in the schema. Marking an unapplied
 * migration as applied silently skips it forever.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import { neon } from "@neondatabase/serverless";

config({ path: ".env.local" });

const WRITE = process.argv.includes("--write");
// Bound the backfill: only migrations up to and including this tag are
// recorded. Without it, a genuinely-unapplied migration at the end of the
// journal would be marked as applied and then skipped forever.
const throughIdx = process.argv.indexOf("--through");
const THROUGH = throughIdx > -1 ? process.argv[throughIdx + 1] : null;
const DIR = "drizzle/migrations";

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  console.error("No DATABASE_URL_UNPOOLED or DATABASE_URL in .env.local");
  process.exit(1);
}

const sql = neon(url);
const host = new URL(url).hostname;

const journal = JSON.parse(
  fs.readFileSync(path.join(DIR, "meta/_journal.json"), "utf8")
);

// Drizzle hashes the entire migration file with sha256 and stores the
// journal's `when` as created_at. See node_modules/drizzle-orm/migrator.js.
const entries = journal.entries.map((e) => {
  const content = fs.readFileSync(path.join(DIR, `${e.tag}.sql`), "utf8");
  return {
    tag: e.tag,
    when: e.when,
    hash: crypto.createHash("sha256").update(content).digest("hex"),
  };
});

const rows = await sql`SELECT hash FROM drizzle.__drizzle_migrations`;
const applied = new Set(rows.map((r) => r.hash));

let candidates = entries;
if (THROUGH) {
  const cut = entries.findIndex((e) => e.tag === THROUGH);
  if (cut === -1) {
    console.error(`--through: no migration tagged "${THROUGH}"`);
    process.exit(1);
  }
  candidates = entries.slice(0, cut + 1);
}

const missing = candidates.filter((e) => !applied.has(e.hash));
const unbounded = entries.filter((e) => !applied.has(e.hash));

console.log(`database host: ${host}`);
console.log(`ledger rows:   ${applied.size}`);
console.log(`journal files: ${entries.length}`);

if (missing.length === 0) {
  console.log("\nLedger is in sync. Nothing to do.");
  process.exit(0);
}

console.log("\nNot recorded in the ledger:");
for (const m of unbounded) {
  const inScope = missing.some((x) => x.tag === m.tag);
  console.log(`  ${m.tag}${inScope ? "" : "   (out of --through range, left alone)"}`);
}

if (!WRITE) {
  console.log(
    "\nReport only. Re-run with --write to record these as applied," +
      "\nbut ONLY after confirming each one is already present in the schema."
  );
  process.exit(0);
}

for (const m of missing) {
  await sql`
    INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
    VALUES (${m.hash}, ${m.when})
  `;
  console.log(`recorded ${m.tag}`);
}

console.log("\nDone. `drizzle-kit migrate` will now apply only new migrations.");
