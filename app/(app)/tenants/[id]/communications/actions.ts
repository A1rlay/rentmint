"use server";

import { revalidatePath } from "next/cache";
import { requireApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import { checkMagicBytes } from "@/lib/uploads";
import { recordAudit } from "@/lib/audit";
import { fromZonedTime } from "date-fns-tz";
import { TIMEZONE } from "@/lib/dates";

const ALLOWED_ATTACHMENT_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const VALID_TYPES = new Set(["call", "sms", "whatsapp", "email", "visit", "other"]);


export async function createCommunication(
  tenantId: string,
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { error: "No encontramos este registro. Puede que se haya archivado; vuelve al inicio y ábrelo de nuevo." };

  const type = (formData.get("type") as string) || "";
  if (!VALID_TYPES.has(type)) return { error: "Elige el tipo de comunicación." };

  const summary = ((formData.get("summary") as string) || "").trim().slice(0, 2000);
  if (!summary) return { error: "Escribe qué se habló o acordó." };

  const dateRaw = (formData.get("occurredAt") as string)?.trim();
  const occurredAt =
    dateRaw && /^\d{4}-\d{2}-\d{2}$/.test(dateRaw)
      ? fromZonedTime(`${dateRaw}T12:00:00`, TIMEZONE)
      : new Date();

  // Validate the attachment BEFORE writing anything. These checks used to
  // run after the insert, so "El archivo pesa más de 10 MB. Elige uno más ligero." came back
  // with the communication already saved, and the owner's retry saved it a
  // second time.
  const file = formData.get("attachment") as File | null;
  const hasAttachment = !!file && file.size > 0;
  if (hasAttachment) {
    if (file.size > 10 * 1024 * 1024) return { error: "El archivo pesa más de 10 MB. Elige uno más ligero." };
    if (!ALLOWED_ATTACHMENT_TYPES.includes(file.type)) {
      return { error: "Ese tipo de archivo no se puede adjuntar. Usa un PDF o una imagen JPEG, PNG o WebP." };
    }
    if (!(await checkMagicBytes(file, ALLOWED_ATTACHMENT_TYPES))) {
      return { error: "No pudimos leer ese archivo; puede estar dañado. Prueba con otro." };
    }
  }

  const created = await scoped.communications.create({
    tenantId,
    type,
    occurredAt,
    summary,
  });

  if (hasAttachment) {
    const buffer = Buffer.from(await file.arrayBuffer());
    await scoped.documents.create({
      tenantId,
      category: "communication_attachment",
      relatedType: "communicationLog",
      relatedId: created.id,
      filename: file.name || "adjunto",
      mimeType: file.type,
      sizeBytes: buffer.byteLength,
      content: buffer,
      uploadedBy: session.user.id,
    });
  }

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "communication.created",
    entityType: "communicationLog",
    entityId: created.id,
    next: { type, occurredAt, summary },
  });

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}

export async function deleteCommunication(
  tenantId: string,
  id: string
): Promise<{ error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const existing = await scoped.communications.get(id);
  if (!existing) return { error: "No encontramos este registro; puede que ya se haya eliminado. Actualiza la página." };

  await scoped.communications.delete(id);
  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "communication.deleted",
    entityType: "communicationLog",
    entityId: id,
    previous: existing,
  });

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}
