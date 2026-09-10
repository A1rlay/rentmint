/**
 * Operator-level queries. Deliberately NOT part of `dal(orgId)`: everything
 * here reads across organizations, which is exactly what the org-scoped DAL
 * exists to prevent. Keeping it in its own module means the scoping rule in
 * lib/dal.ts stays absolute — "every query in that file is org-scoped" has
 * no exceptions to remember.
 *
 * Every function here must be called behind `requireOperator()`.
 */
import { desc, eq, sql } from "drizzle-orm";
import { db, organization, user, tenant } from "@/lib/db";
import type { AccessStatus, Organization } from "@/lib/db";

export type AccountRow = Organization & {
  ownerName: string | null;
  ownerEmail: string | null;
  customerCount: number;
};

/** Every account, newest first, with the owner's contact details. */
export async function listAccounts(): Promise<AccountRow[]> {
  const rows = await db
    .select({
      org: organization,
      ownerName: user.name,
      ownerEmail: user.email,
      customerCount: sql<number>`(
        SELECT count(*)::int FROM ${tenant}
        WHERE ${tenant.orgId} = ${organization.id}
      )`,
    })
    .from(organization)
    .leftJoin(user, eq(user.organizationId, organization.id))
    .orderBy(desc(organization.createdAt));

  return rows.map((r) => ({
    ...r.org,
    ownerName: r.ownerName,
    ownerEmail: r.ownerEmail,
    customerCount: r.customerCount,
  }));
}

export async function getAccount(orgId: string): Promise<Organization | null> {
  const rows = await db
    .select()
    .from(organization)
    .where(eq(organization.id, orgId))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Moves an account between access states. Returns the previous status so the
 * caller can write a meaningful audit row, or null if the org is gone —
 * callers treat null as "nothing happened" rather than assuming success.
 */
export async function setAccessStatus(params: {
  orgId: string;
  status: AccessStatus;
  note: string | null;
  actorId: string;
}): Promise<{ previous: AccessStatus } | null> {
  const existing = await getAccount(params.orgId);
  if (!existing) return null;

  const updated = await db
    .update(organization)
    .set({
      accessStatus: params.status,
      accessNote: params.note,
      approvedAt: params.status === "approved" ? new Date() : existing.approvedAt,
      approvedBy: params.status === "approved" ? params.actorId : existing.approvedBy,
      updatedAt: new Date(),
    })
    .where(eq(organization.id, params.orgId))
    .returning({ id: organization.id });

  if (updated.length === 0) return null;
  return { previous: existing.accessStatus as AccessStatus };
}
