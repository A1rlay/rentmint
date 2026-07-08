/**
 * Data Access Layer — all queries are owner-scoped.
 * Raw `db` is never imported from pages or server actions.
 */
import { eq, and, desc } from "drizzle-orm";
import { db, tenant, rentPayment, billType, bill, user } from "@/lib/db";
import type {
  NewTenant, NewRentPayment, Tenant, RentPayment,
  BillType, Bill, NewBill,
} from "@/lib/db";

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
            imageUrl: bill.imageUrl,
            imageBlobPath: bill.imageBlobPath,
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
  };
}

// ─── Public portal lookup (not owner-scoped) ──────────────────────────────

export type PortalData = {
  tenant: Tenant & { ownerName: string };
  payments: RentPayment[];
  bills: (Bill & { typeName: string })[];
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

  const [payments, bills] = await Promise.all([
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
        imageUrl: bill.imageUrl,
        imageBlobPath: bill.imageBlobPath,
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
  ]);

  return { tenant: { ...t, ownerName }, payments, bills };
}
