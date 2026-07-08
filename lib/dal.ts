/**
 * Data Access Layer — all queries are owner-scoped.
 * Raw `db` is never imported from pages or server actions.
 */
import { eq, and, desc } from "drizzle-orm";
import { db, tenant, rentPayment } from "@/lib/db";
import type { NewTenant, NewRentPayment, Tenant, RentPayment } from "@/lib/db";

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
          .set({ active: false, archivedAt: new Date(), updatedAt: new Date() })
          .where(and(eq(tenant.id, id), eq(tenant.ownerId, ownerId)))
          .returning();
        return rows.length > 0;
      },
    },

    payments: {
      async forTenant(tenantId: string): Promise<RentPayment[]> {
        return db
          .select()
          .from(rentPayment)
          .where(
            and(
              eq(rentPayment.tenantId, tenantId),
              eq(rentPayment.ownerId, ownerId)
            )
          )
          .orderBy(desc(rentPayment.periodYear), desc(rentPayment.periodMonth));
      },

      async get(
        tenantId: string,
        year: number,
        month: number
      ): Promise<RentPayment | null> {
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
            target: [
              rentPayment.tenantId,
              rentPayment.periodYear,
              rentPayment.periodMonth,
            ],
            set: {
              paidAmountCentavos: data.paidAmountCentavos,
              paidAt: data.paidAt,
              lateFeeAmountCentavos: data.lateFeeAmountCentavos,
              lateFeePercent: data.lateFeePercent,
              note: data.note,
              updatedAt: new Date(),
            },
          })
          .returning();
        return rows[0];
      },

      async unmark(
        tenantId: string,
        year: number,
        month: number
      ): Promise<boolean> {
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
  };
}
