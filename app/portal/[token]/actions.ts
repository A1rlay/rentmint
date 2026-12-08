"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { acknowledgePaymentByToken } from "@/lib/dal";
import { recordAudit } from "@/lib/audit";
import { db, tenant } from "@/lib/db";
import { eq } from "drizzle-orm";

export async function acknowledgePayment(
  token: string,
  year: number,
  month: number,
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string; ok?: boolean }> {
  const name = ((formData.get("name") as string) || "").trim().slice(0, 200);
  if (!name) return { error: "Escribe tu nombre completo para enviar la confirmación." };
  const comment = ((formData.get("comment") as string) || "").trim().slice(0, 1000) || null;

  const hdrs = await headers();
  const ipAddress = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

  const updated = await acknowledgePaymentByToken(token, year, month, {
    name,
    comment,
    ipAddress,
  });
  if (!updated) return { error: "No pudimos enviar tu confirmación. Vuelve a intentarlo en un momento." };

  const rows = await db
    .select({ id: tenant.id, orgId: tenant.orgId })
    .from(tenant)
    .where(eq(tenant.inviteToken, token))
    .limit(1);
  if (rows[0]) {
    await recordAudit({
      orgId: rows[0].orgId,
      actorType: "tenant",
      actorId: rows[0].id,
      action: "payment.acknowledged",
      entityType: "rentPayment",
      entityId: updated.id,
      next: {
        acknowledgedByName: name,
        acknowledgmentComment: comment,
        periodYear: updated.periodYear,
        periodMonth: updated.periodMonth,
      },
    });
  }

  revalidatePath(`/portal/${token}`);
  return { ok: true };
}
