"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/session";
import { dal } from "@/lib/dal";
import { recordAudit } from "@/lib/audit";

// See app/(app)/tenants/actions.ts for why this delegates to
// requireSession() (redirects to /login) instead of throwing.
async function getOwner() {
  const { user } = await requireSession();
  return user;
}

export async function restoreTenantAction(tenantId: string): Promise<{ ok: boolean }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);
  const ok = await scoped.tenants.restore(tenantId);
  // This is the restore path actually wired to the UI (the archived-tenants
  // list), unlike restoreTenant in ../actions.ts which is unused dead code.
  // It was missing the audit entry that every other restore/archive path
  // records — restoring a tenant left no trace in the timeline.
  if (ok) {
    await recordAudit({
      ownerId: owner.id,
      actorType: "owner",
      actorId: owner.id,
      action: "tenant.restored",
      entityType: "tenant",
      entityId: tenantId,
    });
  }
  revalidatePath("/tenants/archived");
  revalidatePath("/dashboard");
  return { ok };
}
