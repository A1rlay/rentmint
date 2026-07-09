/**
 * Immutable audit trail. Only an insert path exists here — there is no
 * update/delete for audit_log anywhere in the codebase, which is the
 * enforcement mechanism.
 */
import { headers } from "next/headers";
import { db, auditLog } from "@/lib/db";

type ActorType = "owner" | "tenant" | "system";

export async function recordAudit(params: {
  ownerId: string;
  actorType: ActorType;
  actorId?: string;
  action: string;
  entityType: string;
  entityId: string;
  previous?: unknown;
  next?: unknown;
}): Promise<void> {
  const hdrs = await headers();
  const ipAddress = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  const userAgent = hdrs.get("user-agent") || null;

  await db.insert(auditLog).values({
    ownerId: params.ownerId,
    actorType: params.actorType,
    actorId: params.actorId ?? null,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    previousValue: params.previous !== undefined ? JSON.stringify(params.previous) : null,
    newValue: params.next !== undefined ? JSON.stringify(params.next) : null,
    ipAddress,
    userAgent,
  });
}
