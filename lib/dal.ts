/**
 * Data Access Layer — every query is scoped to one organization.
 * Raw `db` is never imported from pages or server actions.
 *
 * Prefer `dalFor(session)` over `dal(orgId)`: it takes an ApprovedSession,
 * so a caller cannot reach the data layer without having passed the access
 * gate. `dal()` stays exported for the few paths that legitimately hold an
 * org id without a session (the portal receipt route, migrations).
 */
// Build-time guard: importing this module from a Client Component is a build
// error instead of a leak. Next resolves `server-only` itself — no package is
// installed (node_modules/next/dist/docs/01-app/02-guides/data-security.md).
import "server-only";
import { randomUUID } from "crypto";
import { eq, and, asc, desc, gte, sql, inArray, isNull, max } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { fromZonedTime } from "date-fns-tz";
import {
  db, tenant, rentPayment, billType, bill, user, document, receiptCounter,
  organization,
  lease, communicationLog, auditLog, paymentTransaction, paymentReport,
  tenantGroup, announcement,
} from "@/lib/db";
import type { Announcement, PaymentReport } from "@/lib/db";
import type { AuditContext } from "@/lib/audit";
import { TIMEZONE, todayMX, yearInAppTZ } from "@/lib/dates";
import { accountFor } from "@/lib/ledger";
import type { Obligation } from "@/lib/ledger";
import type { PayInfo } from "@/lib/queue";
import type { Movement } from "@/lib/report-data";
import {
  OWNER_BOARD_LIMIT, PORTAL_BOARD_LIMIT, PINNED_MAX,
  isUniqueViolation, isForeignKeyViolation,
  isGroupArchivedViolation, isPinLimitViolation,
} from "@/lib/groups";
import type {
  NewTenant, NewRentPayment, Tenant, RentPayment,
  BillType, Bill, NewBill, Document, NewDocument,
  Lease, NewLease, CommunicationLog, NewCommunicationLog, AuditLog,
  PaymentTransaction,
} from "@/lib/db";

/** The subset of a new document's fields callers supply for an attachment upload. */
type NewAttachment = Pick<
  NewDocument,
  "filename" | "mimeType" | "sizeBytes" | "content" | "uploadedBy"
>;

import type { ApprovedSession } from "@/lib/session";
import type { Installment } from "@/lib/schedule";

/**
 * A rent_payment row belonging to a MENSUAL agreement, where the calendar
 * period is guaranteed present.
 *
 * Since migration 0010 `period_year` / `period_month` are nullable — that is
 * what makes a weekly plan representable. But every screen built before Tier 1
 * (the dashboard punctuality figure, the tenant payment grid, the portal, the
 * CSV and PDF exports) keys payments by `${year}-${month}` and indexes month
 * names by `periodMonth - 1`. Handing those an installment with a null period
 * would not raise an error; it would silently produce a `"null-null"` map key
 * that every non-monthly row collides on, and an `undefined` month name in the
 * exports.
 *
 * So `forTenant` narrows to monthly rows and returns this type, and the
 * non-monthly obligation list has its own accessor (`allForTenant`). Callers
 * are separated by which question they are asking, not by a runtime filter
 * each screen has to remember to apply.
 */
export type MonthlyRentPayment = RentPayment & {
  periodYear: number;
  periodMonth: number;
};

// ─── Groups and announcements: shapes ─────────────────────────────────────

/** A group plus the two counts every list of groups shows. */
export type GroupSummary = {
  id: string;
  name: string;
  /** Null for a live group. Set once, on archive; there is no un-archive. */
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** ACTIVE (non-archived) tenants currently in the group. */
  memberCount: number;
  /** Announcements that have not been soft-deleted. */
  announcementCount: number;
};

/** What a member row needs to be listed and linked — never the whole tenant. */
export type GroupMember = {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  photoDocumentId: string | null;
};

/** Just enough of a group to name it in a message, an audit row or a URL. */
export type GroupRef = { id: string; name: string };

export type GroupCreateResult =
  | { ok: true; group: GroupRef }
  /** Another LIVE group of this organization already has that name. */
  | { ok: false; reason: "duplicate" };

export type GroupRenameResult =
  /** `changed: false` — the name was already exactly that; nothing written. */
  | { ok: true; changed: boolean; group: GroupRef }
  | { ok: false; reason: "duplicate" }
  /** No LIVE group with that id here: it is unknown, foreign, or archived. */
  | { ok: false; reason: "not_found" };

/**
 * What an assignment did, decided inside the statement that did it — so
 * "nothing changed" is never guessed to mean "the group is archived".
 */
export type AssignResult =
  | {
      status: "ok";
      /** Tenants whose group actually changed (active or not). */
      changed: number;
      /** Of those, ACTIVE tenants — the ones `members()` will now list. */
      changedActive: number;
      /** ACTIVE tenants that were already in the group. */
      alreadyActive: number;
      /** INACTIVE tenants among those requested (assigned, but not listed). */
      inactive: number;
      /** Groups the changed tenants came out of. */
      previousGroupIds: string[];
    }
  | { status: "group_not_found" }
  | { status: "group_archived" }
  /** At least one id is not a tenant of this organization. Nothing written. */
  | { status: "tenant_not_found" };

export type UnassignResult = {
  /** How many of the ids are tenants of this organization. */
  found: number;
  /** How many were actually removed from a group. */
  changed: number;
  /** How many of the found tenants have no group now (changed or already). */
  ungrouped: number;
  previousGroupIds: string[];
};

export type AnnouncementCreateResult =
  | { status: "created"; id: string; groupId: string }
  /** The same draft id was already published here: nothing written, no audit. */
  | { status: "repeat"; id: string; groupId: string }
  | { status: "group_not_found" }
  | { status: "group_archived" }
  | { status: "pin_limit" }
  /** The draft id belongs to some other announcement. */
  | { status: "id_conflict" };

export type AnnouncementWriteResult =
  /** `changed: false` — already in the requested state; nothing written. */
  | { status: "ok"; changed: boolean; groupId: string }
  /** Unknown, foreign, or soft-deleted. */
  | { status: "not_found" }
  | { status: "group_archived" }
  | { status: "pin_limit" };

/**
 * An announcement as the PORTAL receives it. Deliberately narrower than the
 * row: no org id, no author id, no `deletedAt` (deleted rows are never sent).
 */
export type PortalAnnouncement = {
  id: string;
  title: string | null;
  body: string;
  pinned: boolean;
  createdAt: Date;
  /** Moves only on a title/body edit; `> createdAt` means "edited". */
  updatedAt: Date;
};

// ─── Payments: shapes ─────────────────────────────────────────────────────

/** One movement of money against one obligation. See `payments.register`. */
export type RegisterParams = {
  /** uuid made in the browser when the sheet opens; it is the ledger row's id. */
  requestId: string;
  tenant: Tenant;
  target: Obligation;
  /** >= 0; 0 only with settle. */
  amountCentavos: number;
  lateFeeCentavos: number;
  settle: boolean;
  receivedAt: Date;
  method: string | null;
  reference: string | null;
  note: string | null;
  createdBy: string;
  reportId: string | null;
};

export type RegisterResult =
  /** `replayed` is true when this request id had already been recorded. */
  | { ok: true; payment: RentPayment; replayed: boolean }
  | { ok: false; reason: "already-settled" | "too-much" | "not-found" | "changed" };

export type UndoResult =
  | { ok: true; voidedReceipt: string | null; previous: RentPayment }
  | { ok: false; reason: "not-found" | "not-paid" };

/** One obligation that already happened before the account existed. */
export type OpeningRow = {
  numero: number | null;
  periodYear: number | null;
  periodMonth: number | null;
  dueDate: string;
  expectedAmountCentavos: number;
};

// Correlated subqueries are written with literal identifiers on purpose.
// When a select has a single FROM table, drizzle renders any column object
// interpolated into a `sql` fragment of the SELECT LIST as a BARE column
// name — so `${tenant.groupId} = ${tenantGroup.id}` would become
// `"group_id" = "id"`, bind both sides to the inner table, and count zero
// rows without raising anything.
const MEMBER_COUNT = sql<number>`(
  SELECT count(*)::int FROM "tenant" m
  WHERE m."group_id" = "tenant_group"."id"
    AND m."org_id" = "tenant_group"."org_id"
    AND m."active" = true
)`.mapWith(Number);

const ANNOUNCEMENT_COUNT = sql<number>`(
  SELECT count(*)::int FROM "announcement" a
  WHERE a."group_id" = "tenant_group"."id"
    AND a."org_id" = "tenant_group"."org_id"
    AND a."deleted_at" IS NULL
)`.mapWith(Number);

const GROUP_SUMMARY_COLUMNS = {
  id: tenantGroup.id,
  name: tenantGroup.name,
  archivedAt: tenantGroup.archivedAt,
  createdAt: tenantGroup.createdAt,
  updatedAt: tenantGroup.updatedAt,
  memberCount: MEMBER_COUNT,
  announcementCount: ANNOUNCEMENT_COUNT,
};

// ─── Writes that carry their own audit row ────────────────────────────────
//
// Every group/announcement write below is ONE statement shaped like
//
//   WITH w AS (UPDATE … RETURNING …),
//        a AS (INSERT INTO audit_log … SELECT … FROM w)
//   SELECT …
//
// sent through `db.batch()` (one HTTP request, one Postgres transaction — see
// lib/db/index.ts). The audit rows are derived FROM the rows the write
// returned, which gives three properties an "audit afterwards" call cannot:
//
//   * they commit or fail together — a failed audit insert leaves no write;
//   * a write that matched nothing audits nothing, with no second query to
//     find out which it was;
//   * the "previous" value in the audit row is read under the same row lock
//     as the write, so it cannot be stale.
//
// It is also why a large archive is safe: the per-member rows are an
// INSERT … SELECT with a fixed handful of bind parameters, however many
// members there are.
//
// Identifiers are literal strings and every parameter used outside a typed
// column position is cast: these statements are not built from column
// objects, and an untyped `$n` inside jsonb_build_object() is an error.

type Row = Record<string, unknown>;

async function atomic(...statements: SQL[]): Promise<Row[][]> {
  const [first, ...rest] = statements.map((statement) => db.execute(statement));
  const results = await db.batch([first, ...rest]);
  return results.map((result) => (result as { rows: Row[] }).rows);
}

const int = (v: unknown) => Number(v ?? 0);
const bool = (v: unknown) => v === true || v === "t" || v === "true";
const idList = (v: unknown) =>
  typeof v === "string" && v !== "" ? v.split(",") : [];

/**
 * `INSERT INTO audit_log … SELECT …` for use as a CTE body. `from` supplies
 * the rows to audit (one audit row per row it yields); `entityId`,
 * `previous` and `next` are SQL expressions over those rows.
 */
function auditFrom(
  orgId: string,
  ctx: AuditContext,
  entry: {
    action: string;
    entityType: string;
    entityId: SQL;
    previous?: SQL;
    next?: SQL;
    from: SQL;
    /** Pre-generated audit row id, when a later statement must find it. */
    id?: string;
  }
): SQL {
  return sql`
    INSERT INTO "audit_log"
      ("id", "org_id", "actor_type", "actor_id", "action", "entity_type",
       "entity_id", "previous_value", "new_value", "ip_address", "user_agent")
    SELECT
      ${entry.id ? sql`${entry.id}::uuid` : sql`gen_random_uuid()`},
      ${orgId}::text, 'owner', ${ctx.actorId}::text,
      ${entry.action}::text, ${entry.entityType}::text,
      ${entry.entityId},
      ${entry.previous ?? sql`NULL::text`},
      ${entry.next ?? sql`NULL::text`},
      ${ctx.ipAddress}::text, ${ctx.userAgent}::text
    ${entry.from}`;
}

/**
 * The preferred entry point. Takes a session that has already cleared the
 * access gate, so reaching the data layer without passing the gate is not
 * expressible.
 */
export function dalFor(session: ApprovedSession) {
  return dal(session.orgId);
}

export function dal(orgId: string) {
  return {
    tenants: {
      async list(): Promise<Tenant[]> {
        return db
          .select()
          .from(tenant)
          .where(and(eq(tenant.orgId, orgId), eq(tenant.active, true)))
          .orderBy(desc(tenant.createdAt));
      },

      async get(id: string): Promise<Tenant | null> {
        const rows = await db
          .select()
          .from(tenant)
          .where(and(eq(tenant.id, id), eq(tenant.orgId, orgId)))
          .limit(1);
        return rows[0] ?? null;
      },

      async create(data: Omit<NewTenant, "orgId">): Promise<Tenant> {
        const rows = await db
          .insert(tenant)
          .values({ ...data, orgId })
          .returning();
        return rows[0];
      },

      /**
       * Creates a tenant and, if a photo is supplied, its photo document —
       * atomically. `db.transaction()` is not usable here (see lib/db/index.ts):
       * the neon-http driver throws at call time. Instead this pre-generates
       * both row IDs and sends both inserts as one `db.batch()`, which the
       * neon-http driver executes as a single all-or-nothing Postgres
       * transaction over one HTTP round trip. Without this, a crash between
       * "insert tenant" and "insert document" / "point tenant at document"
       * left either an orphaned document row or a tenant with no photo
       * pointer — see HANDOFFS for the incident this replaced.
       */
      async createWithPhoto(
        data: Omit<NewTenant, "orgId">,
        photo: NewAttachment | null,
        /**
         * Given when the tenant is created already in a group: the
         * `tenant.group_changed` audit row then goes in the SAME batch as the
         * insert, so a customer is never in a group with no record of it.
         */
        groupAudit?: { ctx: AuditContext; groupName: string } | null
      ): Promise<Tenant> {
        const audited = groupAudit && data.groupId ? groupAudit : null;
        if (!photo && !audited) return this.create(data);

        const tenantId = randomUUID();
        const documentId = photo ? randomUUID() : null;
        const insertTenant = db
          .insert(tenant)
          .values({
            ...data,
            id: tenantId,
            orgId,
            ...(documentId ? { photoDocumentId: documentId } : {}),
          })
          .returning();
        const insertDocument =
          photo && documentId
            ? db
                .insert(document)
                .values({
                  id: documentId,
                  orgId,
                  tenantId,
                  category: "tenant_photo",
                  relatedType: "tenant",
                  relatedId: tenantId,
                  ...photo,
                })
                .returning({ id: document.id })
            : null;
        const insertAudit = audited
          ? db
              .insert(auditLog)
              .values({
                orgId,
                actorType: "owner",
                actorId: audited.ctx.actorId,
                action: "tenant.group_changed",
                entityType: "tenant",
                entityId: tenantId,
                previousValue: JSON.stringify({ groupId: null, groupName: null }),
                newValue: JSON.stringify({
                  groupId: data.groupId,
                  groupName: audited.groupName,
                }),
                ipAddress: audited.ctx.ipAddress,
                userAgent: audited.ctx.userAgent,
              })
              .returning({ id: auditLog.id })
          : null;

        // The tenant insert is always first, so its rows are always results[0].
        const results = await db.batch([
          insertTenant,
          ...(insertDocument ? [insertDocument] : []),
          ...(insertAudit ? [insertAudit] : []),
        ]);
        return (results[0] as Tenant[])[0];
      },

      async update(
        id: string,
        data: Partial<Omit<NewTenant, "id" | "orgId">>
      ): Promise<Tenant | null> {
        const rows = await db
          .update(tenant)
          .set({ ...data, updatedAt: new Date() })
          .where(and(eq(tenant.id, id), eq(tenant.orgId, orgId)))
          .returning();
        return rows[0] ?? null;
      },

      /**
       * Updates a tenant's fields and, when `photoChange` is given, replaces
       * its photo document — atomically, via the same `db.batch()` approach
       * as `createWithPhoto` (see that comment). This matters more here than
       * on create: the old code inserted the new document, deleted the old
       * one, and only *then* updated tenant.photoDocumentId in a separate
       * statement. A crash between the delete and the update left the tenant
       * pointing at a document id that no longer exists (a dangling
       * reference, not just an orphan). Batching the update-pointer,
       * insert-new-document and delete-old-document into one transaction
       * removes that window entirely.
       */
      async updateWithPhoto(
        id: string,
        data: Partial<Omit<NewTenant, "id" | "orgId">>,
        photoChange: { newPhoto: NewAttachment; deleteOldDocumentId: string | null } | null
      ): Promise<Tenant | null> {
        if (!photoChange) return this.update(id, data);

        const documentId = randomUUID();
        const updateTenantQuery = db
          .update(tenant)
          .set({ ...data, photoDocumentId: documentId, updatedAt: new Date() })
          .where(and(eq(tenant.id, id), eq(tenant.orgId, orgId)))
          .returning();
        const insertDocQuery = db
          .insert(document)
          .values({
            id: documentId,
            orgId,
            tenantId: id,
            category: "tenant_photo",
            relatedType: "tenant",
            relatedId: id,
            ...photoChange.newPhoto,
          })
          .returning();

        const results = photoChange.deleteOldDocumentId
          ? await db.batch([
              updateTenantQuery,
              insertDocQuery,
              db
                .delete(document)
                .where(
                  and(
                    eq(document.id, photoChange.deleteOldDocumentId),
                    eq(document.orgId, orgId)
                  )
                )
                .returning(),
            ])
          : await db.batch([updateTenantQuery, insertDocQuery]);

        return results[0][0] ?? null;
      },

      async archive(id: string): Promise<boolean> {
        const rows = await db
          .update(tenant)
          .set({
            active: false,
            archivedAt: new Date(),
            updatedAt: new Date(),
            // The portal token is deliberately NOT cleared here. Archiving is
            // a filing action by the owner; it must not permanently destroy a
            // paid-off customer's access to their own payment history — and
            // restore() never brought the token back, so the loss was
            // unrecoverable. Use revokePortalLink() to actually cut access.
          })
          .where(and(eq(tenant.id, id), eq(tenant.orgId, orgId)))
          .returning();
        return rows.length > 0;
      },

      async restore(id: string): Promise<boolean> {
        const rows = await db
          .update(tenant)
          .set({ active: true, archivedAt: null, updatedAt: new Date() })
          .where(and(eq(tenant.id, id), eq(tenant.orgId, orgId)))
          .returning();
        return rows.length > 0;
      },

      async listArchived(): Promise<Tenant[]> {
        return db
          .select()
          .from(tenant)
          .where(and(eq(tenant.orgId, orgId), eq(tenant.active, false)))
          .orderBy(desc(tenant.archivedAt));
      },
    },

    payments: {
      /**
       * Every MONTHLY obligation for a tenant, newest period first.
       *
       * Deliberately narrowed: see `MonthlyRentPayment`. Non-monthly
       * installments are excluded because every caller of this method keys its
       * result by (year, month) and would silently corrupt itself on a row
       * whose period is null. A weekly or quincenal plan's obligations come
       * from `allForTenant` instead.
       */
      async forTenant(tenantId: string): Promise<MonthlyRentPayment[]> {
        const rows = await db
          .select()
          .from(rentPayment)
          .where(
            and(
              eq(rentPayment.tenantId, tenantId),
              eq(rentPayment.orgId, orgId),
              sql`${rentPayment.periodYear} IS NOT NULL`
            )
          )
          .orderBy(desc(rentPayment.periodYear), desc(rentPayment.periodMonth));
        return rows as MonthlyRentPayment[];
      },

      /**
       * Every obligation for a tenant regardless of frequency, ordered by the
       * only key that is meaningful for all of them: the ordinal.
       *
       * `numero` rather than `due_date` because the ordinal is the identity
       * the customer's paper contract uses ("pago 24 de 36"), and because two
       * obligations can share a due date after a clamp while their ordinals
       * never collide.
       */
      /**
       * Records one abono against an obligation and re-derives that
       * obligation's settled state from the transaction ledger.
       *
       * The obligation's paid_amount_centavos is a CACHE of the ledger, never
       * an independent source of truth — recomputing it with a SUM over
       * payment_transaction means a retry or a concurrent write converges on
       * the same answer instead of double-counting.
       *
       * `paid_at` is set only when the ledger covers the full expected amount
       * plus any late fee. A partially-paid obligation therefore still reads
       * as unsettled everywhere in the app, which is what the operator means
       * by "he still owes for that week".
       */
      async recordTransaction(params: {
        paymentId: string;
        tenantId: string;
        amountCentavos: number;
        receivedAt: Date;
        method: string | null;
        reference: string | null;
        note: string | null;
        source?: string;
        createdBy: string;
      }): Promise<RentPayment | null> {
        await db.insert(paymentTransaction).values({
          paymentId: params.paymentId,
          orgId,
          tenantId: params.tenantId,
          amountCentavos: params.amountCentavos,
          receivedAt: params.receivedAt,
          method: params.method,
          reference: params.reference,
          note: params.note,
          source: params.source ?? "captura",
          createdBy: params.createdBy,
        });

        const rows = await db
          .update(rentPayment)
          .set({
            paidAmountCentavos: sql`(
              SELECT COALESCE(SUM(${paymentTransaction.amountCentavos}), 0)
              FROM ${paymentTransaction}
              WHERE ${paymentTransaction.paymentId} = ${rentPayment.id}
            )`,
            paidAt: sql`CASE WHEN (
              SELECT COALESCE(SUM(${paymentTransaction.amountCentavos}), 0)
              FROM ${paymentTransaction}
              WHERE ${paymentTransaction.paymentId} = ${rentPayment.id}
            ) >= ${rentPayment.expectedAmountCentavos} + ${rentPayment.lateFeeAmountCentavos}
            THEN (
              SELECT MAX(${paymentTransaction.receivedAt})
              FROM ${paymentTransaction}
              WHERE ${paymentTransaction.paymentId} = ${rentPayment.id}
            ) ELSE NULL END`,
            updatedAt: new Date(),
          })
          .where(
            and(eq(rentPayment.id, params.paymentId), eq(rentPayment.orgId, orgId))
          )
          .returning();
        return rows[0] ?? null;
      },

      /** One obligation by id, org-scoped. */
      async getById(paymentId: string): Promise<RentPayment | null> {
        const rows = await db
          .select()
          .from(rentPayment)
          .where(and(eq(rentPayment.id, paymentId), eq(rentPayment.orgId, orgId)))
          .limit(1);
        return rows[0] ?? null;
      },

      /** The abono ledger for one obligation, oldest first. */
      async transactionsFor(paymentId: string): Promise<PaymentTransaction[]> {
        return db
          .select()
          .from(paymentTransaction)
          .where(
            and(
              eq(paymentTransaction.paymentId, paymentId),
              eq(paymentTransaction.orgId, orgId)
            )
          )
          .orderBy(paymentTransaction.receivedAt);
      },

      async allForTenant(tenantId: string): Promise<RentPayment[]> {
        return db
          .select()
          .from(rentPayment)
          .where(
            and(eq(rentPayment.tenantId, tenantId), eq(rentPayment.orgId, orgId))
          )
          .orderBy(rentPayment.numero, rentPayment.dueDate);
      },

      /**
       * Materialises a whole PLAZO_FIJO schedule in ONE round trip.
       *
       * 48 installments must be 48 rows or zero rows: a partially written plan
       * is worse than none, because the customer's contract says 48 and the app
       * would show 31. `db.transaction()` is unusable on the neon-http driver
       * (see lib/db/index.ts), so this is a single `db.batch()` — one HTTP
       * request that Postgres executes as one all-or-nothing transaction —
       * rather than 48 sequential inserts.
       *
       * Not idempotent by convention but by CONSTRAINT: the unique index on
       * (tenant_id, numero) added in 0010 means a retried batch raises rather
       * than double-billing. That holds for the console and any future importer
       * too, which an application-level check would not.
       */
      async createSchedule(
        tenantId: string,
        installments: Installment[],
        lateFeePercent: string
      ): Promise<number> {
        if (installments.length === 0) return 0;
        const values = installments.map((i) => ({
          tenantId,
          orgId,
          numero: i.numero,
          periodYear: i.periodYear,
          periodMonth: i.periodMonth,
          dueDate: i.dueDate,
          expectedAmountCentavos: i.expectedAmountCentavos,
          lateFeePercent,
        }));
        // One statement, not one per row: `insert().values(array)` emits a
        // single multi-row INSERT.
        await db.batch([db.insert(rentPayment).values(values)]);
        return values.length;
      },

      async get(tenantId: string, year: number, month: number): Promise<RentPayment | null> {
        const rows = await db
          .select()
          .from(rentPayment)
          .where(
            and(
              eq(rentPayment.tenantId, tenantId),
              eq(rentPayment.orgId, orgId),
              eq(rentPayment.periodYear, year),
              eq(rentPayment.periodMonth, month)
            )
          )
          .limit(1);
        return rows[0] ?? null;
      },

      /**
       * Upsert a MONTHLY obligation, keyed by (tenant, year, month).
       *
       * `targetWhere` is not optional decoration: since 0010 the arbiter index
       * is PARTIAL (`WHERE period_year IS NOT NULL`), and Postgres refuses an
       * ON CONFLICT whose predicate does not imply the index's — "there is no
       * unique or exclusion constraint matching the ON CONFLICT
       * specification". Without this clause every "marcar como pagado" would
       * fail at runtime.
       */
      async upsert(data: Omit<NewRentPayment, "orgId">): Promise<RentPayment> {
        const rows = await db
          .insert(rentPayment)
          .values({ ...data, orgId })
          .onConflictDoUpdate({
            target: [rentPayment.tenantId, rentPayment.periodYear, rentPayment.periodMonth],
            targetWhere: sql`${rentPayment.periodYear} IS NOT NULL`,
            set: {
              numero: data.numero ?? null,
              expectedAmountCentavos: data.expectedAmountCentavos,
              paidAmountCentavos: data.paidAmountCentavos,
              paidAt: data.paidAt,
              lateFeeAmountCentavos: data.lateFeeAmountCentavos,
              lateFeePercent: data.lateFeePercent,
              paymentMethod: data.paymentMethod,
              paymentReference: data.paymentReference,
              note: data.note,
              updatedAt: new Date(),
            },
          })
          .returning();
        return rows[0];
      },

      async unmark(tenantId: string, year: number, month: number): Promise<boolean> {
        const rows = await db
          .update(rentPayment)
          .set({ paidAmountCentavos: null, paidAt: null, updatedAt: new Date() })
          .where(
            and(
              eq(rentPayment.tenantId, tenantId),
              eq(rentPayment.orgId, orgId),
              eq(rentPayment.periodYear, year),
              eq(rentPayment.periodMonth, month)
            )
          )
          .returning();
        return rows.length > 0;
      },

      /**
       * Owner-side approval of a tenant's payment acknowledgment. A tenant
       * confirming receipt via the portal is only a claim — this is what
       * makes it count.
       */
      async verifyAcknowledgment(
        tenantId: string,
        year: number,
        month: number
      ): Promise<RentPayment | null> {
        const rows = await db
          .update(rentPayment)
          .set({ acknowledgmentVerifiedAt: new Date(), updatedAt: new Date() })
          .where(
            and(
              eq(rentPayment.tenantId, tenantId),
              eq(rentPayment.orgId, orgId),
              eq(rentPayment.periodYear, year),
              eq(rentPayment.periodMonth, month),
              sql`${rentPayment.acknowledgedAt} IS NOT NULL`
            )
          )
          .returning();
        return rows[0] ?? null;
      },

      /**
       * Rejects a tenant's acknowledgment claim, clearing it so the tenant
       * can resubmit.
       */
      async rejectAcknowledgment(
        tenantId: string,
        year: number,
        month: number
      ): Promise<RentPayment | null> {
        const rows = await db
          .update(rentPayment)
          .set({
            acknowledgedAt: null,
            acknowledgedByName: null,
            acknowledgmentComment: null,
            acknowledgmentIp: null,
            acknowledgmentVerifiedAt: null,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(rentPayment.tenantId, tenantId),
              eq(rentPayment.orgId, orgId),
              eq(rentPayment.periodYear, year),
              eq(rentPayment.periodMonth, month)
            )
          )
          .returning();
        return rows[0] ?? null;
      },

      /**
       * Every obligation of every ACTIVE customer, in one query, grouped by
       * customer. A customer with no obligations is absent from the map.
       */
      async forActiveTenants(): Promise<Map<string, RentPayment[]>> {
        const rows = await db
          .select({ payment: rentPayment })
          .from(rentPayment)
          .innerJoin(tenant, eq(tenant.id, rentPayment.tenantId))
          .where(
            and(
              eq(rentPayment.orgId, orgId),
              eq(tenant.orgId, orgId),
              eq(tenant.active, true)
            )
          )
          .orderBy(rentPayment.numero, rentPayment.dueDate);
        const byTenant = new Map<string, RentPayment[]>();
        for (const { payment } of rows) {
          const list = byTenant.get(payment.tenantId);
          if (list) list.push(payment);
          else byTenant.set(payment.tenantId, [payment]);
        }
        return byTenant;
      },

      /**
       * Every live movement of money received since `from`. Imported history
       * (`migracion`) and customers archived since are included: that money
       * was collected, whatever its source.
       */
      async movements(from: Date): Promise<Movement[]> {
        return db
          .select({
            tenantId: paymentTransaction.tenantId,
            amountCentavos: paymentTransaction.amountCentavos,
            receivedAt: paymentTransaction.receivedAt,
          })
          .from(paymentTransaction)
          .where(
            and(
              eq(paymentTransaction.orgId, orgId),
              isNull(paymentTransaction.reversedAt),
              gte(paymentTransaction.receivedAt, from)
            )
          );
      },

      /**
       * Every live movement received since `from`, newest first, with the
       * customer's name and whether its obligation is settled.
       */
      async receivedSince(from: Date): Promise<
        {
          id: string;
          paymentId: string;
          tenantId: string;
          tenantName: string;
          amountCentavos: number;
          receivedAt: Date;
          method: string | null;
          settled: boolean;
        }[]
      > {
        const rows = await db
          .select({
            id: paymentTransaction.id,
            paymentId: paymentTransaction.paymentId,
            tenantId: paymentTransaction.tenantId,
            tenantName: tenant.name,
            amountCentavos: paymentTransaction.amountCentavos,
            receivedAt: paymentTransaction.receivedAt,
            method: paymentTransaction.method,
            paidAt: rentPayment.paidAt,
          })
          .from(paymentTransaction)
          .innerJoin(
            tenant,
            and(eq(tenant.id, paymentTransaction.tenantId), eq(tenant.orgId, orgId))
          )
          .innerJoin(
            rentPayment,
            and(eq(rentPayment.id, paymentTransaction.paymentId), eq(rentPayment.orgId, orgId))
          )
          .where(
            and(
              eq(paymentTransaction.orgId, orgId),
              isNull(paymentTransaction.reversedAt),
              gte(paymentTransaction.receivedAt, from)
            )
          )
          .orderBy(desc(paymentTransaction.receivedAt), desc(paymentTransaction.createdAt));
        return rows.map((r) => ({
          id: r.id,
          paymentId: r.paymentId,
          tenantId: r.tenantId,
          tenantName: r.tenantName,
          amountCentavos: r.amountCentavos,
          receivedAt: r.receivedAt,
          method: r.method,
          settled: r.paidAt !== null,
        }));
      },

      /**
       * Registers one movement of money against one obligation.
       *
       * Every statement runs in ONE `db.batch()` (one Postgres transaction), so
       * the movement, the recomputed cache and the report confirmation commit
       * or fail together. The outcome is read back inside the same batch, so
       * a retry with the same `requestId` converges instead of double-counting.
       */
      async register(p: RegisterParams): Promise<RegisterResult> {
        const t = p.tenant.id;
        const o = p.target;
        const reportId = p.reportId;
        const key =
          o.periodYear !== null
            ? sql`"period_year" = ${o.periodYear}::smallint AND "period_month" = ${o.periodMonth}::smallint`
            : sql`"numero" = ${o.numero}::int`;

        const statements: SQL[] = [];
        // 0. Two confirmations of one report wait for each other.
        if (reportId !== null) {
          statements.push(sql`
            SELECT "id" FROM "payment_report"
            WHERE "id" = ${reportId}::uuid AND "org_id" = ${orgId} AND "tenant_id" = ${t}::uuid
            FOR UPDATE`);
        }
        // 1. The obligation does not exist yet: create it, unless the money is refused.
        if (o.paymentId === null) {
          statements.push(sql`
            INSERT INTO "rent_payment"
              ("tenant_id","org_id","numero","period_year","period_month","due_date","expected_amount_centavos","late_fee_percent")
            SELECT ${t}::uuid, ${orgId}::text, ${o.numero}::int, ${o.periodYear}::smallint, ${o.periodMonth}::smallint,
              ${o.dueDate}::date, ${o.expectedCentavos}::int, ${p.tenant.lateFeePercent}::numeric
            WHERE ${p.settle}::boolean OR ${p.amountCentavos}::int <= ${o.expectedCentavos}::int + ${p.lateFeeCentavos}::int
            ON CONFLICT DO NOTHING`);
        }
        // 2. The movement. FOR UPDATE makes a second, simultaneous payment wait and then see the first one.
        const movementAt = statements.length;
        const reportOpen =
          reportId !== null
            ? sql`AND EXISTS (
                SELECT 1 FROM "payment_report" pr
                WHERE pr."id" = ${reportId}::uuid AND pr."org_id" = ${orgId}
                  AND pr."tenant_id" = x."tenant_id" AND pr."status" = 'pending')`
            : sql``;
        statements.push(sql`
          INSERT INTO "payment_transaction"
            ("id","payment_id","org_id","tenant_id","amount_centavos","received_at","method","reference","note","source","created_by")
          SELECT ${p.requestId}::uuid, x."id", x."org_id", x."tenant_id", ${p.amountCentavos}::int,
            ${p.receivedAt.toISOString()}::timestamp, ${p.method}::text, ${p.reference}::text, ${p.note}::text,
            'captura', ${p.createdBy}::text
          FROM "rent_payment" x
          WHERE x."org_id" = ${orgId} AND x."tenant_id" = ${t}::uuid AND (${key}) AND x."paid_at" IS NULL
            AND (${p.settle}::boolean OR COALESCE(x."paid_amount_centavos",0) + ${p.amountCentavos}::int <= x."expected_amount_centavos" + ${p.lateFeeCentavos}::int)
            ${reportOpen}
          FOR UPDATE OF x
          ON CONFLICT ("id") DO NOTHING
          RETURNING "id"`);
        // 3. Recompute from the ledger. Runs only when the movement exists, so a refused payment changes nothing.
        statements.push(sql`
          WITH s AS (
            SELECT x."id", SUM(l."amount_centavos")::int AS total, MAX(l."received_at") AS last_at
            FROM "rent_payment" x JOIN "payment_transaction" l ON l."payment_id" = x."id" AND l."reversed_at" IS NULL
            WHERE x."org_id" = ${orgId} AND x."tenant_id" = ${t}::uuid AND (${key})
              AND EXISTS (SELECT 1 FROM "payment_transaction" r WHERE r."id" = ${p.requestId}::uuid AND r."amount_centavos" = ${p.amountCentavos}::int AND r."payment_id" = x."id" AND r."reversed_at" IS NULL)
            GROUP BY x."id"
          ), f AS (
            SELECT s.*, CASE WHEN ${p.settle}::boolean THEN LEAST(${p.lateFeeCentavos}::int, s.total) ELSE ${p.lateFeeCentavos}::int END AS fee FROM s
          )
          UPDATE "rent_payment" u SET
            "late_fee_amount_centavos" = f.fee,
            "agreed_amount_centavos" = CASE WHEN ${p.settle}::boolean AND u."expected_amount_centavos" <> f.total - f.fee THEN COALESCE(u."agreed_amount_centavos", u."expected_amount_centavos") ELSE u."agreed_amount_centavos" END,
            "expected_amount_centavos" = CASE WHEN ${p.settle}::boolean THEN f.total - f.fee ELSE u."expected_amount_centavos" END,
            "paid_amount_centavos" = f.total,
            "paid_at" = CASE WHEN ${p.settle}::boolean OR f.total >= u."expected_amount_centavos" + f.fee THEN f.last_at ELSE NULL END,
            "payment_method" = ${p.method}::text, "payment_reference" = ${p.reference}::text, "note" = COALESCE(${p.note}::text, u."note"),
            "updated_at" = now()
          FROM f WHERE u."id" = f."id" AND u."paid_at" IS NULL`);
        // 4. Confirm the customer's claim, when this payment answers one.
        if (reportId !== null) {
          statements.push(sql`
            UPDATE "payment_report" SET "status" = 'confirmed', "resolved_at" = now(), "resolved_by" = ${p.createdBy}::text
            WHERE "id" = ${reportId}::uuid AND "org_id" = ${orgId} AND "tenant_id" = ${t}::uuid AND "status" = 'pending'
              AND EXISTS (SELECT 1 FROM "payment_transaction" r WHERE r."id" = ${p.requestId}::uuid AND r."amount_centavos" = ${p.amountCentavos}::int AND r."org_id" = ${orgId})`);
        }
        // 5. The outcome: the obligation row and whether this request's movement is recorded on it.
        statements.push(sql`
          SELECT x."id", x."paid_at", EXISTS (SELECT 1 FROM "payment_transaction" r WHERE r."id" = ${p.requestId}::uuid AND r."amount_centavos" = ${p.amountCentavos}::int AND r."payment_id" = x."id" AND r."reversed_at" IS NULL) AS recorded
          FROM "rent_payment" x WHERE x."org_id" = ${orgId} AND x."tenant_id" = ${t}::uuid AND (${key})`);
        // 6. The reasons, used only when the outcome says nothing was recorded.
        statements.push(sql`
          SELECT EXISTS (SELECT 1 FROM "payment_transaction" WHERE "id" = ${p.requestId}::uuid) AS id_used,
            (${reportId}::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "payment_report" WHERE "id" = ${reportId}::uuid AND "org_id" = ${orgId} AND "tenant_id" = ${t}::uuid AND "status" = 'pending')) AS report_closed`);

        // Found by position from the end: statements 0, 1 and 4 are optional.
        const results = await atomic(...statements);
        const movement = results[movementAt] ?? [];
        const row = results.at(-2)?.[0];
        const reasons = results.at(-1)?.[0];

        if (row && bool(row.recorded)) {
          const loaded = await db
            .select()
            .from(rentPayment)
            .where(and(eq(rentPayment.id, String(row.id)), eq(rentPayment.orgId, orgId)))
            .limit(1);
          const payment = loaded[0];
          if (!payment) return { ok: false, reason: "not-found" };
          return { ok: true, payment, replayed: movement.length === 0 };
        }
        if (row && row.paid_at !== null && row.paid_at !== undefined) {
          return { ok: false, reason: "already-settled" };
        }
        if (reasons && (bool(reasons.id_used) || bool(reasons.report_closed))) {
          return { ok: false, reason: "changed" };
        }
        if (!row && o.paymentId !== null) return { ok: false, reason: "not-found" };
        return { ok: false, reason: "too-much" };
      },

      /**
       * Reverts every live movement of one obligation and clears its settled
       * state. The movements stay in the ledger, marked `reversed_at`.
       */
      async undo(paymentId: string): Promise<UndoResult> {
        const rows = await db
          .select()
          .from(rentPayment)
          .where(and(eq(rentPayment.id, paymentId), eq(rentPayment.orgId, orgId)))
          .limit(1);
        const previous = rows[0];
        if (!previous) return { ok: false, reason: "not-found" };
        if (previous.paidAt === null && (previous.paidAmountCentavos ?? 0) === 0) {
          return { ok: false, reason: "not-paid" };
        }

        await atomic(
          // The lock makes undo wait for a registration in progress.
          sql`SELECT "id" FROM "rent_payment" WHERE "id" = ${paymentId}::uuid AND "org_id" = ${orgId} FOR UPDATE`,
          sql`UPDATE "payment_transaction" SET "reversed_at" = now()
            WHERE "payment_id" = ${paymentId}::uuid AND "org_id" = ${orgId} AND "reversed_at" IS NULL`,
          sql`UPDATE "rent_payment" SET "paid_amount_centavos" = NULL, "paid_at" = NULL, "late_fee_amount_centavos" = 0,
            "expected_amount_centavos" = COALESCE("agreed_amount_centavos","expected_amount_centavos"), "agreed_amount_centavos" = NULL,
            "payment_method" = NULL, "payment_reference" = NULL, "receipt_number" = NULL, "updated_at" = now()
            WHERE "id" = ${paymentId}::uuid AND "org_id" = ${orgId}`
        );
        return { ok: true, voidedReceipt: previous.receiptNumber, previous };
      },

      /**
       * Assigns a permanent receipt number on first access and returns it.
       * Never reassigns or reuses a number once issued, even across
       * unmark/re-mark cycles. Null for an unpaid row or an opening balance.
       */
      async receiptNumberFor(paymentId: string): Promise<string | null> {
        const rows = await db
          .select({
            id: rentPayment.id,
            receiptNumber: rentPayment.receiptNumber,
            paidAt: rentPayment.paidAt,
            paymentMethod: rentPayment.paymentMethod,
          })
          .from(rentPayment)
          .where(and(eq(rentPayment.id, paymentId), eq(rentPayment.orgId, orgId)))
          .limit(1);
        const existing = rows[0];
        if (!existing) return null;
        if (existing.paidAt === null || existing.paymentMethod === "opening") return null;
        if (existing.receiptNumber) return existing.receiptNumber;

        // The folio year is the year where the business is, not where the
        // server is: on a UTC host, a receipt issued at 18:30 on 31 December
        // local time used to be numbered into the following year.
        const issueYear = yearInAppTZ(new Date());
        const counterRows = await db
          .insert(receiptCounter)
          .values({ orgId, year: issueYear, lastNumber: 1 })
          .onConflictDoUpdate({
            target: [receiptCounter.orgId, receiptCounter.year],
            set: { lastNumber: sql`${receiptCounter.lastNumber} + 1` },
          })
          .returning();
        const number = `RM-${issueYear}-${String(counterRows[0].lastNumber).padStart(6, "0")}`;

        const updated = await db
          .update(rentPayment)
          .set({ receiptNumber: number })
          .where(
            and(
              eq(rentPayment.id, existing.id),
              sql`${rentPayment.receiptNumber} IS NULL`,
              sql`${rentPayment.paidAt} IS NOT NULL`
            )
          )
          .returning({ receiptNumber: rentPayment.receiptNumber });
        if (updated[0]) return updated[0].receiptNumber;

        // Nothing was stored: read back what is there, never the number that was not stored.
        const reread = await db
          .select({ receiptNumber: rentPayment.receiptNumber })
          .from(rentPayment)
          .where(eq(rentPayment.id, existing.id))
          .limit(1);
        return reread[0]?.receiptNumber ?? null;
      },

      /**
       * Writes the obligations that happened before the account existed. They
       * are settled by definition: no ledger rows, no receipt.
       */
      async createOpening(tenantId: string, rows: OpeningRow[]): Promise<number> {
        if (rows.length === 0) return 0;
        const values = rows.map((r) => ({
          tenantId,
          orgId,
          numero: r.numero,
          periodYear: r.periodYear,
          periodMonth: r.periodMonth,
          dueDate: r.dueDate,
          expectedAmountCentavos: r.expectedAmountCentavos,
          paidAmountCentavos: r.expectedAmountCentavos,
          paidAt: fromZonedTime(`${r.dueDate}T12:00:00`, TIMEZONE),
          paymentMethod: "opening",
        }));
        await db.insert(rentPayment).values(values).onConflictDoNothing();
        return rows.length;
      },

      /**
       * Settles existing obligations as opening balances: the expected amount
       * is taken as paid, at noon of the due date in the app's zone.
       */
      async settleOpening(ids: string[]): Promise<number> {
        if (ids.length === 0) return 0;
        const changed = await db
          .update(rentPayment)
          .set({
            paidAmountCentavos: sql`"expected_amount_centavos"`,
            paymentMethod: "opening",
            paidAt: sql`("due_date" + time '12:00') AT TIME ZONE ${TIMEZONE}::text AT TIME ZONE 'UTC'`,
            updatedAt: new Date(),
          })
          .where(
            and(
              inArray(rentPayment.id, ids),
              eq(rentPayment.orgId, orgId),
              isNull(rentPayment.paidAt)
            )
          )
          .returning({ id: rentPayment.id });
        return changed.length;
      },

      /**
       * Inserts unpaid obligations for a plan: one multi-row insert, and a row
       * that already exists (same ordinal or period) is left alone.
       */
      async materialize(tenantId: string, rows: OpeningRow[], lateFeePercent: string): Promise<number> {
        if (rows.length === 0) return 0;
        const values = rows.map((i) => ({
          tenantId,
          orgId,
          numero: i.numero,
          periodYear: i.periodYear,
          periodMonth: i.periodMonth,
          dueDate: i.dueDate,
          expectedAmountCentavos: i.expectedAmountCentavos,
          lateFeePercent,
        }));
        await db.insert(rentPayment).values(values).onConflictDoNothing();
        return rows.length;
      },

      /** Every obligation of the business, archived customers included, by customer name then due date. */
      async exportRows(): Promise<
        { tenant: Pick<Tenant, "name" | "address" | "active" | "paymentCount">; payment: RentPayment }[]
      > {
        return db
          .select({
            tenant: {
              name: tenant.name,
              address: tenant.address,
              active: tenant.active,
              paymentCount: tenant.paymentCount,
            },
            payment: rentPayment,
          })
          .from(rentPayment)
          .innerJoin(tenant, eq(tenant.id, rentPayment.tenantId))
          .where(and(eq(rentPayment.orgId, orgId), eq(tenant.orgId, orgId)))
          .orderBy(asc(tenant.name), asc(rentPayment.dueDate));
      },

      /**
       * Assigns a permanent receipt number to the obligation of this month.
       * Finds the row, then numbers it through `receiptNumberFor`.
       */
      async getOrAssignReceiptNumber(
        tenantId: string,
        year: number,
        month: number
      ): Promise<string | null> {
        const rows = await db
          .select({ id: rentPayment.id })
          .from(rentPayment)
          .where(
            and(
              eq(rentPayment.tenantId, tenantId),
              eq(rentPayment.orgId, orgId),
              eq(rentPayment.periodYear, year),
              eq(rentPayment.periodMonth, month)
            )
          )
          .limit(1);
        const existing = rows[0];
        if (!existing) return null;
        return this.receiptNumberFor(existing.id);
      },
    },

    documents: {
      async create(data: Omit<NewDocument, "orgId">): Promise<Document> {
        const rows = await db
          .insert(document)
          .values({ ...data, orgId })
          .returning();
        return rows[0];
      },

      async get(id: string): Promise<Document | null> {
        const rows = await db
          .select()
          .from(document)
          .where(and(eq(document.id, id), eq(document.orgId, orgId)))
          .limit(1);
        return rows[0] ?? null;
      },

      async delete(id: string): Promise<boolean> {
        const rows = await db
          .delete(document)
          .where(and(eq(document.id, id), eq(document.orgId, orgId)))
          .returning();
        return rows.length > 0;
      },

      async forEntity(relatedType: string, relatedId: string): Promise<Document[]> {
        return db
          .select()
          .from(document)
          .where(
            and(
              eq(document.orgId, orgId),
              eq(document.relatedType, relatedType),
              eq(document.relatedId, relatedId)
            )
          )
          .orderBy(desc(document.createdAt));
      },

      /**
       * Metadata only — never the file bytes.
       *
       * This feeds the customer page, which lists filenames and links. A bare
       * SELECT * pulled every attachment's `content` (bytea) out of Postgres
       * and, because the rows crossed into client components, serialised them
       * into the RSC payload — so a 15MB signed lease was downloaded by every
       * visitor to the page whether or not they ever opened it.
       *
       * The bytes are served separately by /api/documents/[id]; anything that
       * genuinely needs them asks for `forTenantWithContent` explicitly.
       */
      async forTenant(tenantId: string): Promise<DocumentMeta[]> {
        return db
          .select({
            id: document.id,
            orgId: document.orgId,
            tenantId: document.tenantId,
            category: document.category,
            relatedType: document.relatedType,
            relatedId: document.relatedId,
            filename: document.filename,
            mimeType: document.mimeType,
            sizeBytes: document.sizeBytes,
            description: document.description,
            uploadedBy: document.uploadedBy,
            createdAt: document.createdAt,
          })
          .from(document)
          .where(and(eq(document.orgId, orgId), eq(document.tenantId, tenantId)))
          .orderBy(desc(document.createdAt));
      },

      /**
       * Full rows including `content`. Only the ZIP export needs this — it
       * writes the actual files. Everything else must use `forTenant`.
       */
      async forTenantWithContent(tenantId: string): Promise<Document[]> {
        return db
          .select()
          .from(document)
          .where(and(eq(document.orgId, orgId), eq(document.tenantId, tenantId)))
          .orderBy(desc(document.createdAt));
      },
    },

    leases: {
      async forTenant(tenantId: string): Promise<Lease[]> {
        return db
          .select()
          .from(lease)
          .where(and(eq(lease.tenantId, tenantId), eq(lease.orgId, orgId)))
          .orderBy(desc(lease.startDate));
      },

      async getCurrent(tenantId: string): Promise<Lease | null> {
        const rows = await db
          .select()
          .from(lease)
          .where(and(eq(lease.tenantId, tenantId), eq(lease.orgId, orgId)))
          .orderBy(desc(lease.startDate))
          .limit(1);
        return rows[0] ?? null;
      },

      async get(id: string): Promise<Lease | null> {
        const rows = await db
          .select()
          .from(lease)
          .where(and(eq(lease.id, id), eq(lease.orgId, orgId)))
          .limit(1);
        return rows[0] ?? null;
      },

      /**
       * The current lease of each ACTIVE customer (the one with the latest
       * start date) when it is still marked active and its end date has
       * arrived by `date`. Ended leases are included: they are what needs
       * attention.
       */
      async endingBy(
        date: string
      ): Promise<{ leaseId: string; tenantId: string; tenantName: string; endDate: string }[]> {
        const rows = await db
          .select({
            id: lease.id,
            tenantId: lease.tenantId,
            tenantName: tenant.name,
            endDate: lease.endDate,
            status: lease.status,
          })
          .from(lease)
          .innerJoin(tenant, eq(tenant.id, lease.tenantId))
          .where(and(eq(lease.orgId, orgId), eq(tenant.orgId, orgId), eq(tenant.active, true)))
          .orderBy(desc(lease.startDate), desc(lease.createdAt));

        // Newest start first, so the first row seen for a customer is the current lease.
        const current = new Map<string, (typeof rows)[number]>();
        for (const row of rows) {
          if (!current.has(row.tenantId)) current.set(row.tenantId, row);
        }

        const ending: { leaseId: string; tenantId: string; tenantName: string; endDate: string }[] = [];
        for (const row of current.values()) {
          if (row.status === "active" && row.endDate !== null && row.endDate <= date) {
            ending.push({
              leaseId: row.id,
              tenantId: row.tenantId,
              tenantName: row.tenantName,
              endDate: row.endDate,
            });
          }
        }
        return ending.sort((a, b) => (a.endDate < b.endDate ? -1 : a.endDate > b.endDate ? 1 : 0));
      },

      async create(data: Omit<NewLease, "orgId">): Promise<Lease> {
        const rows = await db
          .insert(lease)
          .values({ ...data, orgId })
          .returning();
        return rows[0];
      },

      async update(
        id: string,
        data: Partial<Omit<NewLease, "id" | "orgId">>
      ): Promise<Lease | null> {
        const rows = await db
          .update(lease)
          .set({ ...data, updatedAt: new Date() })
          .where(and(eq(lease.id, id), eq(lease.orgId, orgId)))
          .returning();
        return rows[0] ?? null;
      },
    },

    paymentReports: {
      /**
       * The customers' "ya pagué" claims still waiting for the owner, oldest
       * first. Only active customers are listed.
       */
      async pending(): Promise<(PaymentReport & { tenantName: string; tenantAddress: string | null })[]> {
        const rows = await db
          .select({
            report: paymentReport,
            tenantName: tenant.name,
            tenantAddress: tenant.address,
          })
          .from(paymentReport)
          .innerJoin(tenant, eq(tenant.id, paymentReport.tenantId))
          .where(
            and(
              eq(paymentReport.orgId, orgId),
              eq(paymentReport.status, "pending"),
              eq(tenant.orgId, orgId),
              eq(tenant.active, true)
            )
          )
          .orderBy(asc(paymentReport.createdAt));
        return rows.map(({ report, tenantName, tenantAddress }) => ({
          ...report,
          tenantName,
          tenantAddress,
        }));
      },

      /** Marks a pending claim as rejected. Null when it is not a pending claim of this business. */
      async reject(id: string, by: string): Promise<PaymentReport | null> {
        const rows = await db
          .update(paymentReport)
          .set({ status: "rejected", resolvedAt: new Date(), resolvedBy: by })
          .where(
            and(
              eq(paymentReport.id, id),
              eq(paymentReport.orgId, orgId),
              eq(paymentReport.status, "pending")
            )
          )
          .returning();
        return rows[0] ?? null;
      },
    },

    reminders: {
      /** When each customer was last sent a reminder from the app, by customer id. */
      async lastByTenant(): Promise<Map<string, Date>> {
        const rows = await db
          .select({ tenantId: auditLog.entityId, lastAt: max(auditLog.createdAt) })
          .from(auditLog)
          .where(and(eq(auditLog.orgId, orgId), eq(auditLog.action, "reminder.opened")))
          .groupBy(auditLog.entityId);
        const byTenant = new Map<string, Date>();
        for (const row of rows) {
          if (row.lastAt) byTenant.set(row.tenantId, row.lastAt);
        }
        return byTenant;
      },
    },

    organization: {
      /** Replaces how customers pay this business. True when the organization row changed. */
      async updatePayInfo(info: PayInfo): Promise<boolean> {
        const rows = await db
          .update(organization)
          .set({
            payBank: info.bank,
            payHolder: info.holder,
            payClabe: info.clabe,
            payNote: info.note,
            updatedAt: new Date(),
          })
          .where(eq(organization.id, orgId))
          .returning({ id: organization.id });
        return rows.length > 0;
      },
    },

    communications: {
      async forTenant(tenantId: string): Promise<CommunicationLog[]> {
        return db
          .select()
          .from(communicationLog)
          .where(and(eq(communicationLog.tenantId, tenantId), eq(communicationLog.orgId, orgId)))
          .orderBy(desc(communicationLog.occurredAt));
      },

      async get(id: string): Promise<CommunicationLog | null> {
        const rows = await db
          .select()
          .from(communicationLog)
          .where(and(eq(communicationLog.id, id), eq(communicationLog.orgId, orgId)))
          .limit(1);
        return rows[0] ?? null;
      },

      async create(data: Omit<NewCommunicationLog, "orgId">): Promise<CommunicationLog> {
        const rows = await db
          .insert(communicationLog)
          .values({ ...data, orgId })
          .returning();
        return rows[0];
      },

      async delete(id: string): Promise<boolean> {
        const rows = await db
          .delete(communicationLog)
          .where(and(eq(communicationLog.id, id), eq(communicationLog.orgId, orgId)))
          .returning();
        return rows.length > 0;
      },
    },

    billTypes: {
      async list(): Promise<BillType[]> {
        return db
          .select()
          .from(billType)
          .where(eq(billType.orgId, orgId))
          .orderBy(billType.name);
      },

      async findOrCreate(name: string): Promise<BillType> {
        const trimmed = name.trim();
        const existing = await db
          .select()
          .from(billType)
          .where(and(eq(billType.orgId, orgId), eq(billType.name, trimmed)))
          .limit(1);
        if (existing[0]) return existing[0];
        const rows = await db
          .insert(billType)
          .values({ orgId, name: trimmed })
          .returning();
        return rows[0];
      },

      async delete(id: string): Promise<boolean> {
        const rows = await db
          .delete(billType)
          .where(and(eq(billType.id, id), eq(billType.orgId, orgId)))
          .returning();
        return rows.length > 0;
      },
    },

    bills: {
      async forTenant(tenantId: string): Promise<(Bill & { typeName: string })[]> {
        const rows = await db
          .select({
            id: bill.id,
            tenantId: bill.tenantId,
            orgId: bill.orgId,
            billTypeId: bill.billTypeId,
            typeName: billType.name,
            periodYear: bill.periodYear,
            periodMonth: bill.periodMonth,
            amountCentavos: bill.amountCentavos,
            imageDocumentId: bill.imageDocumentId,
            paid: bill.paid,
            paidAt: bill.paidAt,
            note: bill.note,
            createdAt: bill.createdAt,
            updatedAt: bill.updatedAt,
          })
          .from(bill)
          .innerJoin(billType, eq(bill.billTypeId, billType.id))
          .where(and(eq(bill.tenantId, tenantId), eq(bill.orgId, orgId)))
          // By the period the receipt COVERS, not the order it was typed in.
          // Entering July's water bill, then May's, then June's previously
          // listed them in that order — which reads as broken to anyone
          // scanning a utility's history. createdAt breaks ties and carries
          // receipts that have no period at all.
          .orderBy(
            desc(bill.periodYear),
            desc(bill.periodMonth),
            desc(bill.createdAt)
          );
        return rows;
      },

      async get(id: string): Promise<Bill | null> {
        const rows = await db
          .select()
          .from(bill)
          .where(and(eq(bill.id, id), eq(bill.orgId, orgId)))
          .limit(1);
        return rows[0] ?? null;
      },

      async create(data: Omit<NewBill, "orgId">): Promise<Bill> {
        const rows = await db
          .insert(bill)
          .values({ ...data, orgId })
          .returning();
        return rows[0];
      },

      /**
       * Same rationale as tenants.createWithPhoto: creates the bill and its
       * attachment document as one `db.batch()` so a crash between the two
       * inserts can't leave the bill without its `imageDocumentId` pointer.
       */
      async createWithImage(
        data: Omit<NewBill, "orgId">,
        image: NewAttachment | null
      ): Promise<Bill> {
        if (!image) return this.create(data);

        const billId = randomUUID();
        const documentId = randomUUID();
        const results = await db.batch([
          db
            .insert(bill)
            .values({ ...data, id: billId, orgId, imageDocumentId: documentId })
            .returning(),
          db
            .insert(document)
            .values({
              id: documentId,
              orgId,
              tenantId: data.tenantId,
              category: "bill_attachment",
              relatedType: "bill",
              relatedId: billId,
              ...image,
            })
            .returning(),
        ]);
        return results[0][0];
      },

      async update(
        id: string,
        data: Partial<Omit<NewBill, "id" | "orgId">>
      ): Promise<Bill | null> {
        const rows = await db
          .update(bill)
          .set({ ...data, updatedAt: new Date() })
          .where(and(eq(bill.id, id), eq(bill.orgId, orgId)))
          .returning();
        return rows[0] ?? null;
      },

      /** Same rationale as tenants.updateWithPhoto. */
      async updateWithImage(
        id: string,
        data: Partial<Omit<NewBill, "id" | "orgId">>,
        imageChange: { newImage: NewAttachment; deleteOldDocumentId: string | null } | null
      ): Promise<Bill | null> {
        if (!imageChange) return this.update(id, data);

        const existing = await this.get(id);
        if (!existing) return null;

        const documentId = randomUUID();
        const updateBillQuery = db
          .update(bill)
          .set({ ...data, imageDocumentId: documentId, updatedAt: new Date() })
          .where(and(eq(bill.id, id), eq(bill.orgId, orgId)))
          .returning();
        const insertDocQuery = db
          .insert(document)
          .values({
            id: documentId,
            orgId,
            tenantId: existing.tenantId,
            category: "bill_attachment",
            relatedType: "bill",
            relatedId: id,
            ...imageChange.newImage,
          })
          .returning();

        const results = imageChange.deleteOldDocumentId
          ? await db.batch([
              updateBillQuery,
              insertDocQuery,
              db
                .delete(document)
                .where(
                  and(
                    eq(document.id, imageChange.deleteOldDocumentId),
                    eq(document.orgId, orgId)
                  )
                )
                .returning(),
            ])
          : await db.batch([updateBillQuery, insertDocQuery]);

        return results[0][0] ?? null;
      },

      async markPaid(id: string): Promise<boolean> {
        const rows = await db
          .update(bill)
          .set({ paid: true, paidAt: new Date(), updatedAt: new Date() })
          .where(and(eq(bill.id, id), eq(bill.orgId, orgId)))
          .returning();
        return rows.length > 0;
      },

      async markUnpaid(id: string): Promise<boolean> {
        const rows = await db
          .update(bill)
          .set({ paid: false, paidAt: null, updatedAt: new Date() })
          .where(and(eq(bill.id, id), eq(bill.orgId, orgId)))
          .returning();
        return rows.length > 0;
      },

      async delete(id: string): Promise<boolean> {
        const rows = await db
          .delete(bill)
          .where(and(eq(bill.id, id), eq(bill.orgId, orgId)))
          .returning();
        return rows.length > 0;
      },
    },

    groups: {
      /** Live groups, A→Z (case-insensitive), with both counts. ONE query. */
      async list(): Promise<GroupSummary[]> {
        return db
          .select(GROUP_SUMMARY_COLUMNS)
          .from(tenantGroup)
          .where(and(eq(tenantGroup.orgId, orgId), isNull(tenantGroup.archivedAt)))
          .orderBy(sql`lower(${tenantGroup.name})`, tenantGroup.id);
      },

      /** Archived groups, most recently archived first. Read-only history. */
      async listArchived(): Promise<GroupSummary[]> {
        return db
          .select(GROUP_SUMMARY_COLUMNS)
          .from(tenantGroup)
          .where(
            and(
              eq(tenantGroup.orgId, orgId),
              sql`${tenantGroup.archivedAt} IS NOT NULL`
            )
          )
          .orderBy(desc(tenantGroup.archivedAt), tenantGroup.id);
      },

      /**
       * One group by id — live OR archived (check `archivedAt`). Null when
       * the id is not this organization's, which is indistinguishable from
       * "does not exist" by design.
       */
      async get(id: string): Promise<GroupSummary | null> {
        const rows = await db
          .select(GROUP_SUMMARY_COLUMNS)
          .from(tenantGroup)
          .where(and(eq(tenantGroup.id, id), eq(tenantGroup.orgId, orgId)))
          .limit(1);
        return rows[0] ?? null;
      },

      /** ACTIVE tenants in the group, A→Z. Empty for an unknown group. */
      async members(groupId: string): Promise<GroupMember[]> {
        return db
          .select({
            id: tenant.id,
            name: tenant.name,
            address: tenant.address,
            phone: tenant.phone,
            photoDocumentId: tenant.photoDocumentId,
          })
          .from(tenant)
          .where(
            and(
              eq(tenant.orgId, orgId),
              eq(tenant.groupId, groupId),
              eq(tenant.active, true)
            )
          )
          .orderBy(sql`lower(${tenant.name})`, tenant.id);
      },

      /**
       * Creates a group and its `group.created` audit row together.
       * Uniqueness is decided by the partial unique index, not by a
       * read-then-insert: two simultaneous creates of the same name cannot
       * both pass, and the loser writes no audit row.
       */
      async create(name: string, ctx: AuditContext): Promise<GroupCreateResult> {
        const id = randomUUID();
        try {
          await atomic(sql`
            WITH w AS (
              INSERT INTO "tenant_group" ("id", "org_id", "name")
              VALUES (${id}::uuid, ${orgId}, ${name})
              RETURNING "id"
            ),
            a AS (${auditFrom(orgId, ctx, {
              action: "group.created",
              entityType: "group",
              entityId: sql`w."id"::text`,
              next: sql`${JSON.stringify({ name })}::text`,
              from: sql`FROM w`,
            })})
            SELECT "id" FROM w`);
          return { ok: true, group: { id, name } };
        } catch (e) {
          if (isUniqueViolation(e)) return { ok: false, reason: "duplicate" };
          throw e;
        }
      },

      /** Live groups only — an archived group keeps the name it died with. */
      async rename(
        id: string,
        name: string,
        ctx: AuditContext
      ): Promise<GroupRenameResult> {
        try {
          const [[row]] = await atomic(sql`
            WITH prev AS (
              SELECT "id", "name" FROM "tenant_group"
              WHERE "id" = ${id}::uuid AND "org_id" = ${orgId} AND "archived_at" IS NULL
              FOR UPDATE
            ),
            w AS (
              UPDATE "tenant_group" g
              SET "name" = ${name}, "updated_at" = now()
              FROM prev
              WHERE g."id" = prev."id" AND prev."name" IS DISTINCT FROM ${name}::text
              RETURNING g."id", prev."name" AS previous_name
            ),
            a AS (${auditFrom(orgId, ctx, {
              action: "group.updated",
              entityType: "group",
              entityId: sql`w."id"::text`,
              previous: sql`jsonb_build_object('name', w.previous_name)::text`,
              next: sql`${JSON.stringify({ name })}::text`,
              from: sql`FROM w`,
            })})
            SELECT
              (SELECT count(*) FROM prev)::int AS found,
              (SELECT count(*) FROM w)::int AS changed`);
          if (int(row.found) === 0) return { ok: false, reason: "not_found" };
          return { ok: true, changed: int(row.changed) > 0, group: { id, name } };
        } catch (e) {
          if (isUniqueViolation(e)) return { ok: false, reason: "duplicate" };
          throw e;
        }
      },

      /**
       * Archives a group and UNGROUPS its members, with every audit row, in
       * one transaction: the `group.archived` row and one
       * `tenant.group_changed` row per member commit with the archive or not
       * at all.
       *
       * TWO statements, deliberately. A statement sees the database as of
       * its own start, so a single statement that waited on the group's row
       * lock would then sweep members from a snapshot taken BEFORE the wait —
       * and miss a tenant whose assignment committed in between. The second
       * statement starts after the lock is held and sees that tenant.
       *
       * The second statement cannot branch on the first (a batch is built up
       * front), so the first leaves a marker it can test: its audit row, whose
       * id is generated here. No marker — the group was unknown, foreign or
       * already archived — and the sweep matches nothing. An already-archived
       * group is therefore never touched by this, and nothing is ever swept
       * without being audited.
       *
       * The per-member audit rows are an INSERT … SELECT: a fixed number of
       * bind parameters whether the group has 2 members or 20 000.
       *
       * Announcements are not touched: they stay, hidden from the portal
       * because the portal only follows live groups.
       */
      async archive(
        id: string,
        ctx: AuditContext
      ): Promise<{ group: GroupRef; ungroupedCount: number } | null> {
        const markerId = randomUUID();
        const [[archived], [swept]] = await atomic(
          sql`
            WITH g AS (
              UPDATE "tenant_group"
              SET "archived_at" = now(), "updated_at" = now()
              WHERE "id" = ${id}::uuid AND "org_id" = ${orgId} AND "archived_at" IS NULL
              RETURNING "id", "name"
            ),
            a AS (${auditFrom(orgId, ctx, {
              id: markerId,
              action: "group.archived",
              entityType: "group",
              entityId: sql`g."id"::text`,
              previous: sql`jsonb_build_object('name', g."name")::text`,
              from: sql`FROM g`,
            })})
            SELECT "id"::text AS id, "name" FROM g`,
          sql`
            WITH g AS (
              SELECT "id", "name" FROM "tenant_group"
              WHERE "id" = ${id}::uuid AND "org_id" = ${orgId}
                AND EXISTS (SELECT 1 FROM "audit_log" WHERE "id" = ${markerId}::uuid)
            ),
            m AS (
              UPDATE "tenant" t
              SET "group_id" = NULL, "updated_at" = now()
              FROM g
              WHERE t."org_id" = ${orgId} AND t."group_id" = g."id"
              RETURNING t."id"
            ),
            a AS (${auditFrom(orgId, ctx, {
              action: "tenant.group_changed",
              entityType: "tenant",
              entityId: sql`m."id"::text`,
              previous: sql`jsonb_build_object('groupId', g."id", 'groupName', g."name")::text`,
              next: sql`${JSON.stringify({
                groupId: null,
                groupName: null,
                reason: "group_archived",
              })}::text`,
              from: sql`FROM m CROSS JOIN g`,
            })})
            SELECT count(*)::int AS ungrouped FROM m`
        );
        if (!archived) return null;
        return {
          group: { id: String(archived.id), name: String(archived.name) },
          ungroupedCount: int(swept?.ungrouped),
        };
      },

      /**
       * Puts tenants in a group (moving them out of any previous one — the
       * column holds one value) and writes one `tenant.group_changed` audit
       * row per tenant that actually moved. ONE statement: all of it or none.
       *
       * All-or-nothing on authorization too: if any id is not a tenant of
       * this organization, nothing is written (`tenant_not_found`).
       *
       * Tenants already in the group are skipped, not rewritten, and that is
       * reported as success with `changed: 0` — a repeated request is not an
       * error, and is never mistaken for an archived group, because the
       * group's state is read in this same statement.
       *
       * The archive race is closed by the database, not here: the trigger on
       * `tenant` (migration 0013) locks the group row and raises RMG01 if it
       * was archived in the meantime. That surfaces as `group_archived`.
       */
      async assignTenants(
        groupId: string,
        tenantIds: string[],
        ctx: AuditContext
      ): Promise<AssignResult> {
        const ids = [...new Set(tenantIds)];
        if (ids.length === 0) {
          return {
            status: "ok", changed: 0, changedActive: 0,
            alreadyActive: 0, inactive: 0, previousGroupIds: [],
          };
        }
        let row: Row;
        try {
          [[row]] = await atomic(sql`
            WITH g AS (
              SELECT "id", "name", "archived_at" FROM "tenant_group"
              WHERE "id" = ${groupId}::uuid AND "org_id" = ${orgId}
            ),
            prev AS (
              SELECT t."id", t."group_id", t."active" FROM "tenant" t
              WHERE t."org_id" = ${orgId} AND t."id" IN ${ids}
              FOR UPDATE
            ),
            w AS (
              UPDATE "tenant" t
              SET "group_id" = g."id", "updated_at" = now()
              FROM prev CROSS JOIN g
              WHERE t."id" = prev."id"
                AND g."archived_at" IS NULL
                AND prev."group_id" IS DISTINCT FROM g."id"
                AND (SELECT count(*) FROM prev) = ${ids.length}::int
              RETURNING t."id", prev."group_id" AS previous_group_id, prev."active"
            ),
            a AS (${auditFrom(orgId, ctx, {
              action: "tenant.group_changed",
              entityType: "tenant",
              entityId: sql`w."id"::text`,
              previous: sql`jsonb_build_object('groupId', w.previous_group_id, 'groupName', pg."name")::text`,
              next: sql`jsonb_build_object('groupId', g."id", 'groupName', g."name")::text`,
              from: sql`FROM w CROSS JOIN g
                LEFT JOIN "tenant_group" pg
                  ON pg."id" = w.previous_group_id AND pg."org_id" = ${orgId}`,
            })})
            SELECT
              (SELECT count(*) FROM g)::int AS group_found,
              COALESCE((SELECT "archived_at" IS NOT NULL FROM g), false) AS group_archived,
              (SELECT count(*) FROM prev)::int AS found,
              (SELECT count(*) FROM prev WHERE NOT "active")::int AS inactive,
              (SELECT count(*) FROM prev p, g
                 WHERE p."active" AND p."group_id" = g."id")::int AS already_active,
              (SELECT count(*) FROM w)::int AS changed,
              (SELECT count(*) FROM w WHERE "active")::int AS changed_active,
              (SELECT string_agg(DISTINCT previous_group_id::text, ',') FROM w) AS previous_group_ids`);
        } catch (e) {
          if (isGroupArchivedViolation(e)) return { status: "group_archived" };
          throw e;
        }
        if (int(row.group_found) === 0) return { status: "group_not_found" };
        if (bool(row.group_archived)) return { status: "group_archived" };
        if (int(row.found) !== ids.length) return { status: "tenant_not_found" };
        return {
          status: "ok",
          changed: int(row.changed),
          changedActive: int(row.changed_active),
          alreadyActive: int(row.already_active),
          inactive: int(row.inactive),
          previousGroupIds: idList(row.previous_group_ids),
        };
      },

      /**
       * Removes tenants from their group, auditing each removal in the same
       * statement. With `onlyFromGroupId`, only those still in THAT group —
       * so a stale screen cannot pull a customer out of a group they were
       * moved to in another tab.
       */
      async unassignTenants(
        tenantIds: string[],
        ctx: AuditContext,
        onlyFromGroupId?: string
      ): Promise<UnassignResult> {
        const ids = [...new Set(tenantIds)];
        if (ids.length === 0) {
          return { found: 0, changed: 0, ungrouped: 0, previousGroupIds: [] };
        }
        const onlyFrom = onlyFromGroupId
          ? sql`AND prev."group_id" = ${onlyFromGroupId}::uuid`
          : sql``;
        const [[row]] = await atomic(sql`
          WITH prev AS (
            SELECT t."id", t."group_id" FROM "tenant" t
            WHERE t."org_id" = ${orgId} AND t."id" IN ${ids}
            FOR UPDATE
          ),
          w AS (
            UPDATE "tenant" t
            SET "group_id" = NULL, "updated_at" = now()
            FROM prev
            WHERE t."id" = prev."id" AND prev."group_id" IS NOT NULL ${onlyFrom}
            RETURNING t."id", prev."group_id" AS previous_group_id
          ),
          a AS (${auditFrom(orgId, ctx, {
            action: "tenant.group_changed",
            entityType: "tenant",
            entityId: sql`w."id"::text`,
            previous: sql`jsonb_build_object('groupId', w.previous_group_id, 'groupName', pg."name")::text`,
            next: sql`${JSON.stringify({ groupId: null, groupName: null })}::text`,
            from: sql`FROM w
              LEFT JOIN "tenant_group" pg
                ON pg."id" = w.previous_group_id AND pg."org_id" = ${orgId}`,
          })})
          SELECT
            (SELECT count(*) FROM prev)::int AS found,
            (SELECT count(*) FROM w)::int AS changed,
            ((SELECT count(*) FROM prev WHERE "group_id" IS NULL)
              + (SELECT count(*) FROM w))::int AS ungrouped,
            (SELECT string_agg(DISTINCT previous_group_id::text, ',') FROM w) AS previous_group_ids`);
        return {
          found: int(row.found),
          changed: int(row.changed),
          ungrouped: int(row.ungrouped),
          previousGroupIds: idList(row.previous_group_ids),
        };
      },
    },

    announcements: {
      /**
       * The owner's board for one group: not deleted, pinned first, then
       * newest first. Works for archived groups too (read-only history).
       *
       * At most OWNER_BOARD_LIMIT rows; `hasMore` says whether older ones
       * exist beyond that (one extra row is fetched to find out), so a
       * truncated board is never presented as a complete one.
       */
      async board(
        groupId: string
      ): Promise<{ rows: Announcement[]; hasMore: boolean }> {
        const rows = await db
          .select()
          .from(announcement)
          .where(
            and(
              eq(announcement.groupId, groupId),
              eq(announcement.orgId, orgId),
              isNull(announcement.deletedAt)
            )
          )
          .orderBy(
            desc(announcement.pinned),
            desc(announcement.createdAt),
            desc(announcement.id)
          )
          .limit(OWNER_BOARD_LIMIT + 1);
        return {
          rows: rows.slice(0, OWNER_BOARD_LIMIT),
          hasMore: rows.length > OWNER_BOARD_LIMIT,
        };
      },

      /** `board(groupId).rows` — kept for callers that do not need `hasMore`. */
      async forGroup(groupId: string): Promise<Announcement[]> {
        return (await this.board(groupId)).rows;
      },

      /** One non-deleted announcement, org-scoped. */
      async get(id: string): Promise<Announcement | null> {
        const rows = await db
          .select()
          .from(announcement)
          .where(
            and(
              eq(announcement.id, id),
              eq(announcement.orgId, orgId),
              isNull(announcement.deletedAt)
            )
          )
          .limit(1);
        return rows[0] ?? null;
      },

      /**
       * Publishes an announcement and its `announcement.created` audit row
       * in one statement.
       *
       * IDEMPOTENT on `id`: the compose form generates it once per draft, so
       * a double click, or a retry after a response that never arrived,
       * replays the same id. `ON CONFLICT (id) DO NOTHING` makes the replay
       * insert nothing — and, because the audit row is derived from the
       * inserted row, audit nothing. It is reported as `repeat` only when the
       * existing row really is this organization's announcement in this
       * group; an id that exists anywhere else is `id_conflict`.
       *
       * Guards, all inside the statement: the group is this organization's
       * and live; a pinned post does not exceed PINNED_MAX. Behind them the
       * trigger on `announcement` enforces the same two rules under a row
       * lock (RMG01, RMG03), which is what makes them hold under concurrency.
       * And the composite foreign key refuses a group of another
       * organization whatever this method does.
       */
      async create(
        data: {
          /** Client-generated draft id, already validated as a uuid; or null. */
          id: string | null;
          groupId: string;
          title: string | null;
          body: string;
          pinned: boolean;
        },
        ctx: AuditContext
      ): Promise<AnnouncementCreateResult> {
        const id = data.id ?? randomUUID();
        let row: Row;
        try {
          [[row]] = await atomic(sql`
            WITH g AS (
              SELECT "id", "name", "archived_at" FROM "tenant_group"
              WHERE "id" = ${data.groupId}::uuid AND "org_id" = ${orgId}
            ),
            pins AS (
              SELECT count(*)::int AS n FROM "announcement"
              WHERE "group_id" = ${data.groupId}::uuid AND "org_id" = ${orgId}
                AND "pinned" AND "deleted_at" IS NULL
            ),
            existing AS (
              SELECT ("org_id" = ${orgId} AND "group_id" = ${data.groupId}::uuid) AS same
              FROM "announcement" WHERE "id" = ${id}::uuid
            ),
            w AS (
              INSERT INTO "announcement"
                ("id", "org_id", "group_id", "title", "body", "pinned",
                 "created_by", "created_at", "updated_at")
              SELECT ${id}::uuid, ${orgId}::text, g."id", ${data.title}::text,
                     ${data.body}::text, ${data.pinned}::boolean,
                     ${ctx.actorId}::text, now(), now()
              FROM g, pins
              WHERE g."archived_at" IS NULL
                AND (NOT ${data.pinned}::boolean OR pins.n < ${PINNED_MAX}::int)
              ON CONFLICT ("id") DO NOTHING
              RETURNING "id", "title", "pinned", "body"
            ),
            a AS (${auditFrom(orgId, ctx, {
              action: "announcement.created",
              entityType: "announcement",
              entityId: sql`w."id"::text`,
              // The body is not copied: the row is never hard-deleted (a
              // trigger refuses it), so it is its own record.
              next: sql`jsonb_build_object(
                'groupId', g."id", 'groupName', g."name", 'title', w."title",
                'pinned', w."pinned", 'bodyLength', char_length(w."body"))::text`,
              from: sql`FROM w CROSS JOIN g`,
            })})
            SELECT
              (SELECT count(*) FROM g)::int AS group_found,
              COALESCE((SELECT "archived_at" IS NOT NULL FROM g), false) AS group_archived,
              (SELECT n FROM pins) AS pins,
              (SELECT count(*) FROM w)::int AS inserted,
              (SELECT count(*) FROM existing)::int AS existed,
              COALESCE((SELECT same FROM existing), false) AS existing_same`);
        } catch (e) {
          if (isGroupArchivedViolation(e)) return { status: "group_archived" };
          if (isPinLimitViolation(e)) return { status: "pin_limit" };
          if (isForeignKeyViolation(e)) return { status: "group_not_found" };
          throw e;
        }

        const groupId = data.groupId;
        if (int(row.inserted) > 0) return { status: "created", id, groupId };
        // Nothing inserted. A replay is recognised first, so that re-sending
        // a published pinned draft is not answered with "pin limit".
        if (int(row.existed) > 0) {
          return bool(row.existing_same)
            ? { status: "repeat", id, groupId }
            : { status: "id_conflict" };
        }
        if (int(row.group_found) === 0) return { status: "group_not_found" };
        if (bool(row.group_archived)) return { status: "group_archived" };
        if (data.pinned && int(row.pins) >= PINNED_MAX) return { status: "pin_limit" };

        // What remains: the id did not exist when this statement began and
        // did by the time it tried to insert — two submissions of the same
        // draft raced, and the other one won. Read it back to say so.
        const raced = await db
          .select({ orgId: announcement.orgId, groupId: announcement.groupId })
          .from(announcement)
          .where(eq(announcement.id, id))
          .limit(1);
        return raced[0]?.orgId === orgId && raced[0].groupId === groupId
          ? { status: "repeat", id, groupId }
          : { status: "id_conflict" };
      },

      /**
       * Edits title/body, auditing the text it replaced, in one statement.
       * Unchanged text is a success that writes nothing. Refused when the
       * announcement is deleted or not this organization's (`not_found`), or
       * its group is archived — an archived board is frozen except for
       * deletion.
       */
      async update(
        id: string,
        data: { title: string | null; body: string },
        ctx: AuditContext
      ): Promise<AnnouncementWriteResult> {
        const [[row]] = await atomic(sql`
          WITH prev AS (
            SELECT x."id", x."group_id", x."title", x."body",
                   (g."archived_at" IS NOT NULL) AS group_archived
            FROM "announcement" x
            JOIN "tenant_group" g ON g."id" = x."group_id" AND g."org_id" = x."org_id"
            WHERE x."id" = ${id}::uuid AND x."org_id" = ${orgId} AND x."deleted_at" IS NULL
            FOR UPDATE OF x
          ),
          w AS (
            UPDATE "announcement" x
            SET "title" = ${data.title}, "body" = ${data.body}, "updated_at" = now()
            FROM prev
            WHERE x."id" = prev."id" AND NOT prev.group_archived
              AND (prev."title" IS DISTINCT FROM ${data.title}::text
                   OR prev."body" IS DISTINCT FROM ${data.body}::text)
            RETURNING x."id", x."title", x."body"
          ),
          a AS (${auditFrom(orgId, ctx, {
            action: "announcement.updated",
            entityType: "announcement",
            entityId: sql`w."id"::text`,
            // Tenants act on what a notice says, so an edit keeps the text
            // it replaced.
            previous: sql`jsonb_build_object('title', prev."title", 'body', prev."body")::text`,
            next: sql`jsonb_build_object('title', w."title", 'body', w."body")::text`,
            from: sql`FROM w JOIN prev ON prev."id" = w."id"`,
          })})
          SELECT
            (SELECT count(*) FROM prev)::int AS found,
            COALESCE((SELECT group_archived FROM prev), false) AS group_archived,
            (SELECT "group_id"::text FROM prev) AS group_id,
            (SELECT count(*) FROM w)::int AS changed`);
        if (int(row.found) === 0) return { status: "not_found" };
        if (bool(row.group_archived)) return { status: "group_archived" };
        return { status: "ok", changed: int(row.changed) > 0, groupId: String(row.group_id) };
      },

      /**
       * Pins or unpins, with its audit row, in one statement. `updated_at`
       * is deliberately left alone — pinning is not an edit, and readers use
       * `updatedAt > createdAt` as "edited". Setting the value it already has
       * is a success that writes nothing.
       *
       * A group may have at most PINNED_MAX pinned announcements: checked in
       * the statement for the ordinary case, and enforced under a row lock
       * by the trigger (RMG03) for two pins racing each other.
       */
      async setPinned(
        id: string,
        pinned: boolean,
        ctx: AuditContext
      ): Promise<AnnouncementWriteResult> {
        let row: Row;
        try {
          [[row]] = await atomic(sql`
            WITH prev AS (
              SELECT x."id", x."group_id", x."pinned",
                     (g."archived_at" IS NOT NULL) AS group_archived
              FROM "announcement" x
              JOIN "tenant_group" g ON g."id" = x."group_id" AND g."org_id" = x."org_id"
              WHERE x."id" = ${id}::uuid AND x."org_id" = ${orgId} AND x."deleted_at" IS NULL
              FOR UPDATE OF x
            ),
            pins AS (
              SELECT count(*)::int AS n FROM "announcement" p, prev
              WHERE p."group_id" = prev."group_id" AND p."org_id" = ${orgId}
                AND p."pinned" AND p."deleted_at" IS NULL AND p."id" <> prev."id"
            ),
            w AS (
              UPDATE "announcement" x
              SET "pinned" = ${pinned}::boolean
              FROM prev
              WHERE x."id" = prev."id" AND NOT prev.group_archived
                AND prev."pinned" IS DISTINCT FROM ${pinned}::boolean
                AND (NOT ${pinned}::boolean OR (SELECT n FROM pins) < ${PINNED_MAX}::int)
              RETURNING x."id", prev."pinned" AS was_pinned
            ),
            a AS (${auditFrom(orgId, ctx, {
              action: "announcement.updated",
              entityType: "announcement",
              entityId: sql`w."id"::text`,
              previous: sql`jsonb_build_object('pinned', w.was_pinned)::text`,
              next: sql`${JSON.stringify({ pinned })}::text`,
              from: sql`FROM w`,
            })})
            SELECT
              (SELECT count(*) FROM prev)::int AS found,
              COALESCE((SELECT group_archived FROM prev), false) AS group_archived,
              (SELECT "group_id"::text FROM prev) AS group_id,
              COALESCE((SELECT "pinned" FROM prev), false) AS was_pinned,
              (SELECT n FROM pins) AS pins,
              (SELECT count(*) FROM w)::int AS changed`);
        } catch (e) {
          if (isPinLimitViolation(e)) return { status: "pin_limit" };
          throw e;
        }
        if (int(row.found) === 0) return { status: "not_found" };
        if (bool(row.group_archived)) return { status: "group_archived" };
        const changed = int(row.changed) > 0;
        if (!changed && pinned && !bool(row.was_pinned) && int(row.pins) >= PINNED_MAX) {
          return { status: "pin_limit" };
        }
        return { status: "ok", changed, groupId: String(row.group_id) };
      },

      /**
       * Soft delete, with its audit row (which keeps the deleted text), in
       * one statement. The row stays; `deleted_at` hides it from every read
       * in this file. Allowed in archived groups. Null if already deleted,
       * unknown or foreign — and then nothing is audited, so a double click
       * writes one audit entry, not two.
       */
      async softDelete(
        id: string,
        ctx: AuditContext
      ): Promise<{ groupId: string } | null> {
        const [[row]] = await atomic(sql`
          WITH w AS (
            UPDATE "announcement"
            SET "deleted_at" = now()
            WHERE "id" = ${id}::uuid AND "org_id" = ${orgId} AND "deleted_at" IS NULL
            RETURNING "id", "group_id", "title", "body", "pinned"
          ),
          a AS (${auditFrom(orgId, ctx, {
            action: "announcement.deleted",
            entityType: "announcement",
            entityId: sql`w."id"::text`,
            previous: sql`jsonb_build_object(
              'groupId', w."group_id", 'title', w."title",
              'body', w."body", 'pinned', w."pinned")::text`,
            from: sql`FROM w`,
          })})
          SELECT (SELECT "group_id"::text FROM w) AS group_id`);
        return row?.group_id ? { groupId: String(row.group_id) } : null;
      },
    },

    /**
     * Read-only aggregation of every audit_log entry touching this tenant
     * or any of its payments/bills/leases/communications, newest first.
     */
    async timeline(tenantId: string): Promise<AuditLog[]> {
      const [payments, bills, leases, comms] = await Promise.all([
        db.select({ id: rentPayment.id }).from(rentPayment).where(eq(rentPayment.tenantId, tenantId)),
        db.select({ id: bill.id }).from(bill).where(eq(bill.tenantId, tenantId)),
        db.select({ id: lease.id }).from(lease).where(eq(lease.tenantId, tenantId)),
        db.select({ id: communicationLog.id }).from(communicationLog).where(eq(communicationLog.tenantId, tenantId)),
      ]);
      const entityIds = [
        tenantId,
        ...payments.map((p) => p.id),
        ...bills.map((b) => b.id),
        ...leases.map((l) => l.id),
        ...comms.map((c) => c.id),
      ];
      if (entityIds.length === 0) return [];

      return db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.orgId, orgId), inArray(auditLog.entityId, entityIds)))
        .orderBy(desc(auditLog.createdAt));
    },
  };
}

// ─── Public portal lookup (not owner-scoped) ──────────────────────────────

/**
 * A document without its bytes. The portal lists filenames and links; the file
 * itself is fetched separately through /api/documents/[id], so carrying the
 * bytea payload into the page render was pure waste.
 */
export type DocumentMeta = Omit<Document, "content">;

export type PortalData = {
  tenant: Tenant & { ownerName: string };
  payments: RentPayment[];
  bills: (Bill & { typeName: string })[];
  leases: Lease[];
  documents: DocumentMeta[];
  /**
   * The tenant's LIVE group, or null (no group, or the group is archived).
   * Use this, not `tenant.groupId`, to decide whether to show a board.
   */
  group: { id: string; name: string } | null;
  /**
   * That group's non-deleted announcements, pinned first, then newest first,
   * at most PORTAL_BOARD_LIMIT. Always [] when `group` is null.
   */
  announcements: PortalAnnouncement[];
  /**
   * True when the group has more non-deleted announcements than were sent —
   * older ones exist that this visitor is not shown. Say so on the page.
   */
  announcementsHasMore: boolean;
  /**
   * True when the announcements query itself failed. `announcements` is then
   * [] and MUST NOT be rendered as "no hay avisos" — the visitor's payment
   * history is still good, only the board could not be loaded.
   */
  announcementsFailed: boolean;
  /** How customers pay this business, from the organization row. */
  pay: PayInfo;
  /** The customer's open "ya pagué" claim, or null. */
  pendingReport: PaymentReport | null;
  /**
   * The customer's latest claim when the owner rejected it less than 30 days
   * ago, or null.
   */
  rejectedReport: PaymentReport | null;
};

export async function getPortalByToken(token: string): Promise<PortalData | null> {
  const rows = await db
    .select({
      tenant: tenant,
      ownerName: organization.name,
      payBank: organization.payBank,
      payHolder: organization.payHolder,
      payClabe: organization.payClabe,
      payNote: organization.payNote,
      groupId: tenantGroup.id,
      groupName: tenantGroup.name,
    })
    .from(tenant)
    .innerJoin(organization, eq(tenant.orgId, organization.id))
    // The group rides along on the lookup that was already happening, so
    // resolving it costs no extra round trip. Joined on the PAIR and only
    // when live: an archived group resolves to null here, which is what
    // keeps its announcements out of the portal.
    .leftJoin(
      tenantGroup,
      and(
        eq(tenantGroup.id, tenant.groupId),
        eq(tenantGroup.orgId, tenant.orgId),
        isNull(tenantGroup.archivedAt)
      )
    )
    .where(and(eq(tenant.inviteToken, token), eq(tenant.active, true)))
    .limit(1);

  if (!rows[0]) return null;

  const { tenant: t, ownerName, payBank, payHolder, payClabe, payNote, groupId, groupName } = rows[0];

  // Check expiry
  if (t.inviteRevokedAt) return null;

  const group =
    groupId !== null && groupName !== null ? { id: groupId, name: groupName } : null;

  // One additional query, and only for a tenant who has a live group. It runs
  // inside the existing Promise.all, so it adds no sequential round trip.
  //
  // Its failure is contained: the board is the least important thing on this
  // page, and it must not take a customer's payment history down with it.
  // The failure is reported, not swallowed — see `announcementsFailed`.
  const announcementsQuery: Promise<
    { ok: true; rows: PortalAnnouncement[] } | { ok: false }
  > = group
    ? db
        .select({
          id: announcement.id,
          title: announcement.title,
          body: announcement.body,
          pinned: announcement.pinned,
          createdAt: announcement.createdAt,
          updatedAt: announcement.updatedAt,
        })
        .from(announcement)
        .where(
          and(
            eq(announcement.groupId, group.id),
            // Redundant given the composite FK; kept so this query is
            // correct on its own terms and uses the full index prefix.
            eq(announcement.orgId, t.orgId),
            isNull(announcement.deletedAt)
          )
        )
        .orderBy(
          desc(announcement.pinned),
          desc(announcement.createdAt),
          desc(announcement.id)
        )
        // One row more than is shown, to know whether the list was cut.
        .limit(PORTAL_BOARD_LIMIT + 1)
        .then(
          (found) => ({ ok: true as const, rows: found }),
          (error: unknown) => {
            console.error("[portal] could not load announcements", error);
            return { ok: false as const };
          }
        )
    : Promise.resolve({ ok: true as const, rows: [] });

  const [payments, bills, leases, documents, board, latestReportRows] = await Promise.all([
    db
      .select()
      .from(rentPayment)
      .where(eq(rentPayment.tenantId, t.id))
      .orderBy(desc(rentPayment.periodYear), desc(rentPayment.periodMonth)),
    db
      .select({
        id: bill.id,
        tenantId: bill.tenantId,
        orgId: bill.orgId,
        billTypeId: bill.billTypeId,
        typeName: billType.name,
        periodYear: bill.periodYear,
        periodMonth: bill.periodMonth,
        amountCentavos: bill.amountCentavos,
        imageDocumentId: bill.imageDocumentId,
        paid: bill.paid,
        paidAt: bill.paidAt,
        note: bill.note,
        createdAt: bill.createdAt,
        updatedAt: bill.updatedAt,
      })
      .from(bill)
      .innerJoin(billType, eq(bill.billTypeId, billType.id))
      .where(eq(bill.tenantId, t.id))
      .orderBy(desc(bill.createdAt)),
    db
      .select()
      .from(lease)
      .where(eq(lease.tenantId, t.id))
      .orderBy(desc(lease.startDate)),
    db
      .select({
        id: document.id,
        orgId: document.orgId,
        tenantId: document.tenantId,
        category: document.category,
        relatedType: document.relatedType,
        relatedId: document.relatedId,
        filename: document.filename,
        mimeType: document.mimeType,
        sizeBytes: document.sizeBytes,
        description: document.description,
        uploadedBy: document.uploadedBy,
        createdAt: document.createdAt,
      })
      // Explicit column list: `select()` pulls the bytea `content` column for
      // every row, so rendering a page that only needs filenames was loading
      // every attached file's bytes into memory.
      .from(document)
      .where(
        and(
          eq(document.tenantId, t.id),
          inArray(document.category, [...PORTAL_VISIBLE_CATEGORIES])
        )
      )
      .orderBy(desc(document.createdAt)),
    announcementsQuery,
    // The latest claim of any status: it decides both the open claim and a
    // recent rejection, so one query serves both.
    db
      .select()
      .from(paymentReport)
      .where(and(eq(paymentReport.tenantId, t.id), eq(paymentReport.orgId, t.orgId)))
      .orderBy(desc(paymentReport.createdAt))
      .limit(1),
  ]);

  const latestReport = latestReportRows[0] ?? null;
  const rejectedWindowMs = 30 * 24 * 60 * 60 * 1000;

  return {
    tenant: { ...t, ownerName },
    payments,
    bills,
    leases,
    documents,
    group,
    announcements: board.ok ? board.rows.slice(0, PORTAL_BOARD_LIMIT) : [],
    announcementsHasMore: board.ok && board.rows.length > PORTAL_BOARD_LIMIT,
    announcementsFailed: !board.ok,
    pay: { bank: payBank, holder: payHolder, clabe: payClabe, note: payNote },
    pendingReport: latestReport?.status === "pending" ? latestReport : null,
    rejectedReport:
      latestReport?.status === "rejected" &&
      latestReport.resolvedAt !== null &&
      Date.now() - latestReport.resolvedAt.getTime() < rejectedWindowMs
        ? latestReport
        : null,
  };
}

/**
 * Serves a document to an unauthenticated portal visitor. Scoped to the
 * tenant behind the invite token — never owner-scoped, since the caller
 * has no session.
 */
/**
 * The only document categories a portal link may serve.
 *
 * Deliberately an allowlist: a new category added for an internal purpose is
 * invisible to the portal until someone consciously adds it here, which is the
 * opposite of the previous behaviour where every new category was published to
 * a forwardable URL by default.
 */
export const PORTAL_VISIBLE_CATEGORIES = [
  "tenant_photo",
  "bill_attachment",
  "lease",
  "amendment",
] as const;

export async function getDocumentForPortalToken(
  token: string,
  documentId: string
): Promise<Document | null> {
  const rows = await db
    .select({ id: tenant.id, inviteRevokedAt: tenant.inviteRevokedAt })
    .from(tenant)
    .where(and(eq(tenant.inviteToken, token), eq(tenant.active, true)))
    .limit(1);
  const t = rows[0];
  if (!t) return null;
  if (t.inviteRevokedAt) return null;

  const docRows = await db
    .select()
    .from(document)
    .where(
      and(
        eq(document.id, documentId),
        eq(document.tenantId, t.id),
        // A category allowlist, not just an ownership check. The portal URL is
        // a bearer credential that gets forwarded through WhatsApp, so "any
        // document filed against this customer" is far too wide a grant once
        // identity scans (INE, CURP, comprobante de domicilio) live in the same
        // table. Only what the customer is entitled to see is reachable.
        inArray(document.category, [...PORTAL_VISIBLE_CATEGORIES])
      )
    )
    .limit(1);
  return docRows[0] ?? null;
}

/**
 * Loads the data needed to render a rent receipt for an unauthenticated
 * portal visitor. Scoped to the tenant behind the invite token, and the
 * requested tenantId must match — never owner-scoped.
 */
export async function getReceiptDataForPortalToken(
  token: string,
  tenantId: string,
  year: number,
  month: number
): Promise<{ tenant: Tenant; ownerName: string; ownerEmail: string; payment: RentPayment } | null> {
  const rows = await db
    .select({ tenant, ownerName: organization.name, ownerEmail: user.email })
    .from(tenant)
    .innerJoin(organization, eq(tenant.orgId, organization.id))
    .innerJoin(user, eq(user.organizationId, organization.id))
    .where(and(eq(tenant.inviteToken, token), eq(tenant.active, true), eq(tenant.id, tenantId)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  if (row.tenant.inviteRevokedAt) return null;

  const paymentRows = await db
    .select()
    .from(rentPayment)
    .where(
      and(
        eq(rentPayment.tenantId, tenantId),
        eq(rentPayment.periodYear, year),
        eq(rentPayment.periodMonth, month)
      )
    )
    .limit(1);
  const payment = paymentRows[0];
  if (!payment) return null;

  return { tenant: row.tenant, ownerName: row.ownerName, ownerEmail: row.ownerEmail, payment };
}

/**
 * One receipt for the customer behind the invite token. The payment must
 * belong to that customer: a link can show only its own receipts.
 */
export async function getReceiptForPortal(
  token: string,
  paymentId: string
): Promise<{ tenant: Tenant; ownerName: string; businessType: string; payment: RentPayment } | null> {
  const rows = await db
    .select({ tenant, ownerName: organization.name, businessType: organization.businessType })
    .from(tenant)
    .innerJoin(organization, eq(tenant.orgId, organization.id))
    .where(and(eq(tenant.inviteToken, token), eq(tenant.active, true)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  if (row.tenant.inviteRevokedAt) return null;

  const paymentRows = await db
    .select()
    .from(rentPayment)
    .where(and(eq(rentPayment.id, paymentId), eq(rentPayment.tenantId, row.tenant.id)))
    .limit(1);
  const payment = paymentRows[0];
  if (!payment) return null;

  return { tenant: row.tenant, ownerName: row.ownerName, businessType: row.businessType, payment };
}

/**
 * A customer's "ya pagué" claim against the oldest obligation that is still
 * owed. One open claim per customer: a second one is `pending-exists`.
 */
export async function createPaymentReportByToken(
  token: string,
  p: { amountCentavos: number; paidOn: string; method: string; reference: string | null }
): Promise<
  | { ok: true; report: PaymentReport }
  | { ok: false; reason: "not-found" | "pending-exists" | "nothing-owed" }
> {
  const rows = await db
    .select({ tenant })
    .from(tenant)
    .where(and(eq(tenant.inviteToken, token), eq(tenant.active, true)))
    .limit(1);
  const t = rows[0]?.tenant;
  if (!t) return { ok: false, reason: "not-found" };
  if (t.inviteRevokedAt) return { ok: false, reason: "not-found" };

  const payments = await db
    .select()
    .from(rentPayment)
    .where(and(eq(rentPayment.tenantId, t.id), eq(rentPayment.orgId, t.orgId)));
  const next = accountFor(t, payments, todayMX()).next;
  if (next === null) return { ok: false, reason: "nothing-owed" };

  const inserted = await db
    .insert(paymentReport)
    .values({
      orgId: t.orgId,
      tenantId: t.id,
      dueDate: next.dueDate,
      amountCentavos: p.amountCentavos,
      paidOn: p.paidOn,
      method: p.method,
      reference: p.reference,
    })
    .onConflictDoNothing()
    .returning();
  const report = inserted[0];
  if (!report) return { ok: false, reason: "pending-exists" };
  return { ok: true, report };
}

/**
 * Tenant-side confirmation of a paid rent period, submitted from the
 * public portal. Scoped to the tenant behind the invite token — never
 * owner-scoped, since the caller has no session.
 *
 * Guarded against overwriting an already owner-verified acknowledgment:
 * without the `acknowledgmentVerifiedAt IS NULL` condition, a tenant could
 * resubmit (e.g. correct a typo in their name) *after* the owner already
 * verified the original claim, silently changing what the owner's
 * verification now points at while leaving `acknowledgmentVerifiedAt` set
 * to the old timestamp — a second source of truth going stale. Once
 * verified, the claim is locked; the owner must `rejectAcknowledgment`
 * (which clears everything, including the verified timestamp) before the
 * tenant can resubmit. Zero rows affected here is treated as rejection by
 * the caller, matching the "guarded UPDATE, zero rows = reject" pattern
 * used elsewhere in this file.
 */
export async function acknowledgePaymentByToken(
  token: string,
  year: number,
  month: number,
  params: { name: string; comment: string | null; ipAddress: string | null }
): Promise<RentPayment | null> {
  const rows = await db
    .select({ id: tenant.id, inviteRevokedAt: tenant.inviteRevokedAt })
    .from(tenant)
    .where(and(eq(tenant.inviteToken, token), eq(tenant.active, true)))
    .limit(1);
  const t = rows[0];
  if (!t) return null;
  if (t.inviteRevokedAt) return null;

  const updated = await db
    .update(rentPayment)
    .set({
      acknowledgedAt: new Date(),
      acknowledgedByName: params.name,
      acknowledgmentComment: params.comment,
      acknowledgmentIp: params.ipAddress,
    })
    .where(
      and(
        eq(rentPayment.tenantId, t.id),
        eq(rentPayment.periodYear, year),
        eq(rentPayment.periodMonth, month),
        sql`${rentPayment.paidAt} IS NOT NULL`,
        sql`${rentPayment.acknowledgmentVerifiedAt} IS NULL`
      )
    )
    .returning();
  return updated[0] ?? null;
}
