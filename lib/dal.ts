/**
 * Data Access Layer — all queries are owner-scoped.
 * Raw `db` is never imported from pages or server actions.
 */
import { randomUUID } from "crypto";
import { eq, and, desc, sql, inArray } from "drizzle-orm";
import {
  db, tenant, rentPayment, billType, bill, user, document, receiptCounter,
  lease, communicationLog, auditLog,
} from "@/lib/db";
import type {
  NewTenant, NewRentPayment, Tenant, RentPayment,
  BillType, Bill, NewBill, Document, NewDocument,
  Lease, NewLease, CommunicationLog, NewCommunicationLog, AuditLog,
} from "@/lib/db";

/** The subset of a new document's fields callers supply for an attachment upload. */
type NewAttachment = Pick<
  NewDocument,
  "filename" | "mimeType" | "sizeBytes" | "content" | "uploadedBy"
>;

export function dal(ownerId: string) {
  return {
    tenants: {
      async list(): Promise<Tenant[]> {
        return db
          .select()
          .from(tenant)
          .where(and(eq(tenant.ownerId, ownerId), eq(tenant.active, true)))
          .orderBy(desc(tenant.createdAt));
      },

      async get(id: string): Promise<Tenant | null> {
        const rows = await db
          .select()
          .from(tenant)
          .where(and(eq(tenant.id, id), eq(tenant.ownerId, ownerId)))
          .limit(1);
        return rows[0] ?? null;
      },

      async create(data: Omit<NewTenant, "ownerId">): Promise<Tenant> {
        const rows = await db
          .insert(tenant)
          .values({ ...data, ownerId })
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
        data: Omit<NewTenant, "ownerId">,
        photo: NewAttachment | null
      ): Promise<Tenant> {
        if (!photo) return this.create(data);

        const tenantId = randomUUID();
        const documentId = randomUUID();
        const results = await db.batch([
          db
            .insert(tenant)
            .values({ ...data, id: tenantId, ownerId, photoDocumentId: documentId })
            .returning(),
          db
            .insert(document)
            .values({
              id: documentId,
              ownerId,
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
        data: Partial<Omit<NewTenant, "id" | "ownerId">>
      ): Promise<Tenant | null> {
        const rows = await db
          .update(tenant)
          .set({ ...data, updatedAt: new Date() })
          .where(and(eq(tenant.id, id), eq(tenant.ownerId, ownerId)))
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
        data: Partial<Omit<NewTenant, "id" | "ownerId">>,
        photoChange: { newPhoto: NewAttachment; deleteOldDocumentId: string | null } | null
      ): Promise<Tenant | null> {
        if (!photoChange) return this.update(id, data);

        const documentId = randomUUID();
        const updateTenantQuery = db
          .update(tenant)
          .set({ ...data, photoDocumentId: documentId, updatedAt: new Date() })
          .where(and(eq(tenant.id, id), eq(tenant.ownerId, ownerId)))
          .returning();
        const insertDocQuery = db
          .insert(document)
          .values({
            id: documentId,
            ownerId,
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
                    eq(document.ownerId, ownerId)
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
            inviteToken: null,
            inviteExpiresAt: null,
          })
          .where(and(eq(tenant.id, id), eq(tenant.ownerId, ownerId)))
          .returning();
        return rows.length > 0;
      },

      async restore(id: string): Promise<boolean> {
        const rows = await db
          .update(tenant)
          .set({ active: true, archivedAt: null, updatedAt: new Date() })
          .where(and(eq(tenant.id, id), eq(tenant.ownerId, ownerId)))
          .returning();
        return rows.length > 0;
      },

      async listArchived(): Promise<Tenant[]> {
        return db
          .select()
          .from(tenant)
          .where(and(eq(tenant.ownerId, ownerId), eq(tenant.active, false)))
          .orderBy(desc(tenant.archivedAt));
      },
    },

    payments: {
      async forTenant(tenantId: string): Promise<RentPayment[]> {
        return db
          .select()
          .from(rentPayment)
          .where(
            and(eq(rentPayment.tenantId, tenantId), eq(rentPayment.ownerId, ownerId))
          )
          .orderBy(desc(rentPayment.periodYear), desc(rentPayment.periodMonth));
      },

      async get(tenantId: string, year: number, month: number): Promise<RentPayment | null> {
        const rows = await db
          .select()
          .from(rentPayment)
          .where(
            and(
              eq(rentPayment.tenantId, tenantId),
              eq(rentPayment.ownerId, ownerId),
              eq(rentPayment.periodYear, year),
              eq(rentPayment.periodMonth, month)
            )
          )
          .limit(1);
        return rows[0] ?? null;
      },

      async upsert(data: Omit<NewRentPayment, "ownerId">): Promise<RentPayment> {
        const rows = await db
          .insert(rentPayment)
          .values({ ...data, ownerId })
          .onConflictDoUpdate({
            target: [rentPayment.tenantId, rentPayment.periodYear, rentPayment.periodMonth],
            set: {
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
              eq(rentPayment.ownerId, ownerId),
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
              eq(rentPayment.ownerId, ownerId),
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
              eq(rentPayment.ownerId, ownerId),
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
              eq(rentPayment.ownerId, ownerId),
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
          .values({ ownerId, year: issueYear, lastNumber: 1 })
          .onConflictDoUpdate({
            target: [receiptCounter.ownerId, receiptCounter.year],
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
      async create(data: Omit<NewDocument, "ownerId">): Promise<Document> {
        const rows = await db
          .insert(document)
          .values({ ...data, ownerId })
          .returning();
        return rows[0];
      },

      async get(id: string): Promise<Document | null> {
        const rows = await db
          .select()
          .from(document)
          .where(and(eq(document.id, id), eq(document.ownerId, ownerId)))
          .limit(1);
        return rows[0] ?? null;
      },

      async delete(id: string): Promise<boolean> {
        const rows = await db
          .delete(document)
          .where(and(eq(document.id, id), eq(document.ownerId, ownerId)))
          .returning();
        return rows.length > 0;
      },

      async forEntity(relatedType: string, relatedId: string): Promise<Document[]> {
        return db
          .select()
          .from(document)
          .where(
            and(
              eq(document.ownerId, ownerId),
              eq(document.relatedType, relatedType),
              eq(document.relatedId, relatedId)
            )
          )
          .orderBy(desc(document.createdAt));
      },

      async forTenant(tenantId: string): Promise<Document[]> {
        return db
          .select()
          .from(document)
          .where(and(eq(document.ownerId, ownerId), eq(document.tenantId, tenantId)))
          .orderBy(desc(document.createdAt));
      },
    },

    leases: {
      async forTenant(tenantId: string): Promise<Lease[]> {
        return db
          .select()
          .from(lease)
          .where(and(eq(lease.tenantId, tenantId), eq(lease.ownerId, ownerId)))
          .orderBy(desc(lease.startDate));
      },

      async getCurrent(tenantId: string): Promise<Lease | null> {
        const rows = await db
          .select()
          .from(lease)
          .where(and(eq(lease.tenantId, tenantId), eq(lease.ownerId, ownerId)))
          .orderBy(desc(lease.startDate))
          .limit(1);
        return rows[0] ?? null;
      },

      async get(id: string): Promise<Lease | null> {
        const rows = await db
          .select()
          .from(lease)
          .where(and(eq(lease.id, id), eq(lease.ownerId, ownerId)))
          .limit(1);
        return rows[0] ?? null;
      },

      async create(data: Omit<NewLease, "ownerId">): Promise<Lease> {
        const rows = await db
          .insert(lease)
          .values({ ...data, ownerId })
          .returning();
        return rows[0];
      },

      async update(
        id: string,
        data: Partial<Omit<NewLease, "id" | "ownerId">>
      ): Promise<Lease | null> {
        const rows = await db
          .update(lease)
          .set({ ...data, updatedAt: new Date() })
          .where(and(eq(lease.id, id), eq(lease.ownerId, ownerId)))
          .returning();
        return rows[0] ?? null;
      },
    },

    communications: {
      async forTenant(tenantId: string): Promise<CommunicationLog[]> {
        return db
          .select()
          .from(communicationLog)
          .where(and(eq(communicationLog.tenantId, tenantId), eq(communicationLog.ownerId, ownerId)))
          .orderBy(desc(communicationLog.occurredAt));
      },

      async get(id: string): Promise<CommunicationLog | null> {
        const rows = await db
          .select()
          .from(communicationLog)
          .where(and(eq(communicationLog.id, id), eq(communicationLog.ownerId, ownerId)))
          .limit(1);
        return rows[0] ?? null;
      },

      async create(data: Omit<NewCommunicationLog, "ownerId">): Promise<CommunicationLog> {
        const rows = await db
          .insert(communicationLog)
          .values({ ...data, ownerId })
          .returning();
        return rows[0];
      },

      async delete(id: string): Promise<boolean> {
        const rows = await db
          .delete(communicationLog)
          .where(and(eq(communicationLog.id, id), eq(communicationLog.ownerId, ownerId)))
          .returning();
        return rows.length > 0;
      },
    },

    billTypes: {
      async list(): Promise<BillType[]> {
        return db
          .select()
          .from(billType)
          .where(eq(billType.ownerId, ownerId))
          .orderBy(billType.name);
      },

      async findOrCreate(name: string): Promise<BillType> {
        const trimmed = name.trim();
        const existing = await db
          .select()
          .from(billType)
          .where(and(eq(billType.ownerId, ownerId), eq(billType.name, trimmed)))
          .limit(1);
        if (existing[0]) return existing[0];
        const rows = await db
          .insert(billType)
          .values({ ownerId, name: trimmed })
          .returning();
        return rows[0];
      },

      async delete(id: string): Promise<boolean> {
        const rows = await db
          .delete(billType)
          .where(and(eq(billType.id, id), eq(billType.ownerId, ownerId)))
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
            ownerId: bill.ownerId,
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
          .where(and(eq(bill.tenantId, tenantId), eq(bill.ownerId, ownerId)))
          .orderBy(desc(bill.createdAt));
        return rows;
      },

      async get(id: string): Promise<Bill | null> {
        const rows = await db
          .select()
          .from(bill)
          .where(and(eq(bill.id, id), eq(bill.ownerId, ownerId)))
          .limit(1);
        return rows[0] ?? null;
      },

      async create(data: Omit<NewBill, "ownerId">): Promise<Bill> {
        const rows = await db
          .insert(bill)
          .values({ ...data, ownerId })
          .returning();
        return rows[0];
      },

      /**
       * Same rationale as tenants.createWithPhoto: creates the bill and its
       * attachment document as one `db.batch()` so a crash between the two
       * inserts can't leave the bill without its `imageDocumentId` pointer.
       */
      async createWithImage(
        data: Omit<NewBill, "ownerId">,
        image: NewAttachment | null
      ): Promise<Bill> {
        if (!image) return this.create(data);

        const billId = randomUUID();
        const documentId = randomUUID();
        const results = await db.batch([
          db
            .insert(bill)
            .values({ ...data, id: billId, ownerId, imageDocumentId: documentId })
            .returning(),
          db
            .insert(document)
            .values({
              id: documentId,
              ownerId,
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
        data: Partial<Omit<NewBill, "id" | "ownerId">>
      ): Promise<Bill | null> {
        const rows = await db
          .update(bill)
          .set({ ...data, updatedAt: new Date() })
          .where(and(eq(bill.id, id), eq(bill.ownerId, ownerId)))
          .returning();
        return rows[0] ?? null;
      },

      /** Same rationale as tenants.updateWithPhoto. */
      async updateWithImage(
        id: string,
        data: Partial<Omit<NewBill, "id" | "ownerId">>,
        imageChange: { newImage: NewAttachment; deleteOldDocumentId: string | null } | null
      ): Promise<Bill | null> {
        if (!imageChange) return this.update(id, data);

        const existing = await this.get(id);
        if (!existing) return null;

        const documentId = randomUUID();
        const updateBillQuery = db
          .update(bill)
          .set({ ...data, imageDocumentId: documentId, updatedAt: new Date() })
          .where(and(eq(bill.id, id), eq(bill.ownerId, ownerId)))
          .returning();
        const insertDocQuery = db
          .insert(document)
          .values({
            id: documentId,
            ownerId,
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
                    eq(document.ownerId, ownerId)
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
          .where(and(eq(bill.id, id), eq(bill.ownerId, ownerId)))
          .returning();
        return rows.length > 0;
      },

      async markUnpaid(id: string): Promise<boolean> {
        const rows = await db
          .update(bill)
          .set({ paid: false, paidAt: null, updatedAt: new Date() })
          .where(and(eq(bill.id, id), eq(bill.ownerId, ownerId)))
          .returning();
        return rows.length > 0;
      },

      async delete(id: string): Promise<boolean> {
        const rows = await db
          .delete(bill)
          .where(and(eq(bill.id, id), eq(bill.ownerId, ownerId)))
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
        .where(and(eq(auditLog.ownerId, ownerId), inArray(auditLog.entityId, entityIds)))
        .orderBy(desc(auditLog.createdAt));
    },
  };
}

// ─── Public portal lookup (not owner-scoped) ──────────────────────────────

export type PortalData = {
  tenant: Tenant & { ownerName: string };
  payments: RentPayment[];
  bills: (Bill & { typeName: string })[];
  leases: Lease[];
  documents: Document[];
};

export async function getPortalByToken(token: string): Promise<PortalData | null> {
  const rows = await db
    .select({
      tenant: tenant,
      ownerName: user.name,
    })
    .from(tenant)
    .innerJoin(user, eq(tenant.ownerId, user.id))
    .where(and(eq(tenant.inviteToken, token), eq(tenant.active, true)))
    .limit(1);

  if (!rows[0]) return null;

  const { tenant: t, ownerName } = rows[0];

  // Check expiry
  if (!t.inviteExpiresAt || t.inviteExpiresAt < new Date()) return null;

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
        ownerId: bill.ownerId,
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
      .select()
      .from(document)
      .where(eq(document.tenantId, t.id))
      .orderBy(desc(document.createdAt)),
  ]);

  return { tenant: { ...t, ownerName }, payments, bills, leases, documents };
}

/**
 * Serves a document to an unauthenticated portal visitor. Scoped to the
 * tenant behind the invite token — never owner-scoped, since the caller
 * has no session.
 */
export async function getDocumentForPortalToken(
  token: string,
  documentId: string
): Promise<Document | null> {
  const rows = await db
    .select({ id: tenant.id, inviteExpiresAt: tenant.inviteExpiresAt })
    .from(tenant)
    .where(and(eq(tenant.inviteToken, token), eq(tenant.active, true)))
    .limit(1);
  const t = rows[0];
  if (!t) return null;
  if (!t.inviteExpiresAt || t.inviteExpiresAt < new Date()) return null;

  const docRows = await db
    .select()
    .from(document)
    .where(and(eq(document.id, documentId), eq(document.tenantId, t.id)))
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
    .select({ tenant, ownerName: user.name, ownerEmail: user.email })
    .from(tenant)
    .innerJoin(user, eq(tenant.ownerId, user.id))
    .where(and(eq(tenant.inviteToken, token), eq(tenant.active, true), eq(tenant.id, tenantId)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  if (!row.tenant.inviteExpiresAt || row.tenant.inviteExpiresAt < new Date()) return null;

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
    .select({ id: tenant.id, inviteExpiresAt: tenant.inviteExpiresAt })
    .from(tenant)
    .where(and(eq(tenant.inviteToken, token), eq(tenant.active, true)))
    .limit(1);
  const t = rows[0];
  if (!t) return null;
  if (!t.inviteExpiresAt || t.inviteExpiresAt < new Date()) return null;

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
