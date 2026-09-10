"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOperator } from "@/lib/session";
import { setAccessStatus } from "@/lib/admin-dal";
import { recordAudit } from "@/lib/audit";
import { ACCESS_STATUSES } from "@/lib/db";

const Schema = z.object({
  orgId: z.string().min(1),
  status: z.enum(ACCESS_STATUSES),
  note: z.string().trim().max(500).optional(),
});

/**
 * The manual approval switch. Guarded by requireOperator() rather than the
 * ordinary gate — this is the one surface that acts across organizations.
 */
export async function updateAccessStatus(
  _prev: unknown,
  formData: FormData
): Promise<{ ok: boolean; error?: string }> {
  const session = await requireOperator();

  const parsed = Schema.safeParse({
    orgId: formData.get("orgId"),
    status: formData.get("status"),
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const { orgId, status, note } = parsed.data;

  // An operator suspending their own account would lock themselves out of
  // the surface they'd need to undo it.
  if (orgId === session.orgId && status !== "approved") {
    return { ok: false, error: "No puedes cambiar el estado de tu propia cuenta." };
  }

  const result = await setAccessStatus({
    orgId,
    status,
    note: note ?? null,
    actorId: session.user.id,
  });

  if (!result) return { ok: false, error: "No se encontró la cuenta." };

  await recordAudit({
    orgId,
    actorType: "system",
    actorId: session.user.id,
    action: `organization.${status}`,
    entityType: "organization",
    entityId: orgId,
    previous: { accessStatus: result.previous },
    next: { accessStatus: status, note: note ?? null },
  });

  revalidatePath("/admin/cuentas");
  return { ok: true };
}
