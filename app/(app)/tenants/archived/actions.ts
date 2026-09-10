"use server";

import { revalidatePath } from "next/cache";
import { requireApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import { recordAudit } from "@/lib/audit";


export async function restoreTenantAction(tenantId: string): Promise<{ ok: boolean }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);
  const ok = await scoped.tenants.restore(tenantId);
  // This is the restore path actually wired to the UI (the archived-tenants
  // list), unlike restoreTenant in ../actions.ts which is unused dead code.
  // It was missing the audit entry that every other restore/archive path
  // records — restoring a tenant left no trace in the timeline.
  if (ok) {
    await recordAudit({
      orgId: session.orgId,
      actorType: "owner",
      actorId: session.user.id,
      action: "tenant.restored",
      entityType: "tenant",
      entityId: tenantId,
    });
  }
  revalidatePath("/tenants/archived");
  revalidatePath("/dashboard");
  return { ok };
}
