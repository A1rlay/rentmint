/**
 * Immutable audit trail. Only an insert path exists here — there is no
 * update/delete for audit_log anywhere in the codebase, which is the
 * enforcement mechanism.
 */
import { headers } from "next/headers";
import { db, auditLog } from "@/lib/db";

type ActorType = "owner" | "tenant" | "system";

export type AuditParams = {
  orgId: string;
  actorType: ActorType;
  actorId?: string;
  action: string;
  entityType: string;
  entityId: string;
  previous?: unknown;
  next?: unknown;
};

/**
 * Who is acting and from where — everything an audit row needs that the data
 * layer cannot know. Group and announcement writes take one of these and put
 * their audit rows in the SAME transaction as the write (see lib/dal.ts), so
 * there is no "write committed, audit lost" window for them.
 */
export type AuditContext = {
  actorId: string;
  ipAddress: string | null;
  userAgent: string | null;
};

export async function auditContext(session: {
  user: { id: string };
}): Promise<AuditContext> {
  const hdrs = await headers();
  return {
    actorId: session.user.id,
    ipAddress: hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
    userAgent: hdrs.get("user-agent") || null,
  };
}

export async function recordAudit(params: AuditParams): Promise<void> {
  const hdrs = await headers();
  const ipAddress = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  const userAgent = hdrs.get("user-agent") || null;

  await db.insert(auditLog).values({
    orgId: params.orgId,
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
