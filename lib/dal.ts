/**
 * Data Access Layer — every query is scoped to one organization.
 * Raw `db` is never imported from pages or server actions.
 *
 * Prefer `dalFor(session)` over `dal(orgId)`: it takes an ApprovedSession,
 * so a caller cannot reach the data layer without having passed the access
 * gate. `dal()` stays exported for the few paths that legitimately hold an
 * org id without a session (the portal receipt route, migrations).
 */
import { randomUUID } from "crypto";
import { eq, and, desc, sql, inArray } from "drizzle-orm";
import {
  db, tenant, rentPayment, billType, bill, user, document, receiptCounter,
  organization,
  lease, communicationLog, auditLog, paymentTransaction,
} from "@/lib/db";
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
        photo: NewAttachment | null
      ): Promise<Tenant> {
        if (!photo) return this.create(data);

        const tenantId = randomUUID();
        const documentId = randomUUID();
        const results = await db.batch([
          db
            .insert(tenant)
            .values({ ...data, id: tenantId, orgId, photoDocumentId: documentId })
            .returning(),
          db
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
            .returning(),
        ]);
        return results[0][0];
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
       * Assigns a permanent receipt number on first access and returns it.
       * Never reassigns or reuses a number once issued, even across
       * unmark/re-mark cycles.
       */
      async getOrAssignReceiptNumber(
        tenantId: string,
        year: number,
        month: number
      ): Promise<string | null> {
        const rows = await db
          .select({ id: rentPayment.id, receiptNumber: rentPayment.receiptNumber })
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
        if (existing.receiptNumber) return existing.receiptNumber;

        const issueYear = new Date().getFullYear();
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
          .where(and(eq(rentPayment.id, existing.id), sql`${rentPayment.receiptNumber} IS NULL`))
          .returning({ receiptNumber: rentPayment.receiptNumber });
        if (updated[0]) return updated[0].receiptNumber;

        // Lost the race to a concurrent request — read back whatever it assigned.
        const reread = await db
          .select({ receiptNumber: rentPayment.receiptNumber })
          .from(rentPayment)
          .where(eq(rentPayment.id, existing.id))
          .limit(1);
        return reread[0]?.receiptNumber ?? number;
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
};

export async function getPortalByToken(token: string): Promise<PortalData | null> {
  const rows = await db
    .select({
      tenant: tenant,
      ownerName: organization.name,
    })
    .from(tenant)
    .innerJoin(organization, eq(tenant.orgId, organization.id))
    .where(and(eq(tenant.inviteToken, token), eq(tenant.active, true)))
    .limit(1);

  if (!rows[0]) return null;

  const { tenant: t, ownerName } = rows[0];

  // Check expiry
  if (t.inviteRevokedAt) return null;

  const [payments, bills, leases, documents] = await Promise.all([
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
  ]);

  return { tenant: { ...t, ownerName }, payments, bills, leases, documents };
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
