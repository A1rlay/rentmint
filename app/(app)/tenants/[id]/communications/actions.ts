"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { dal } from "@/lib/dal";
import { checkMagicBytes } from "@/lib/uploads";
import { recordAudit } from "@/lib/audit";
import { fromZonedTime } from "date-fns-tz";
import { TIMEZONE } from "@/lib/dates";

const ALLOWED_ATTACHMENT_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const VALID_TYPES = new Set(["call", "sms", "whatsapp", "email", "visit", "other"]);

async function getOwner() {
  const hdrs = await headers();
  const session = await auth.api.getSession({ headers: hdrs });
  if (!session) throw new Error("No autenticado");
  return session.user;
}

export async function createCommunication(
  tenantId: string,
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { error: "Inquilino no encontrado" };

  const type = (formData.get("type") as string) || "";
  if (!VALID_TYPES.has(type)) return { error: "Tipo inválido" };

  const summary = ((formData.get("summary") as string) || "").trim().slice(0, 2000);
  if (!summary) return { error: "La descripción es requerida" };

  const dateRaw = (formData.get("occurredAt") as string)?.trim();
  const occurredAt =
    dateRaw && /^\d{4}-\d{2}-\d{2}$/.test(dateRaw)
      ? fromZonedTime(`${dateRaw}T12:00:00`, TIMEZONE)
      : new Date();

  const created = await scoped.communications.create({
    tenantId,
    type,
    occurredAt,
    summary,
  });

  const file = formData.get("attachment") as File | null;
  if (file && file.size > 0) {
    if (file.size > 10 * 1024 * 1024) return { error: "El archivo no puede exceder 10 MB" };
    if (!ALLOWED_ATTACHMENT_TYPES.includes(file.type)) {
      return { error: "Formato inválido (PDF, JPEG, PNG o WebP)" };
    }
    if (!(await checkMagicBytes(file, ALLOWED_ATTACHMENT_TYPES))) {
      return { error: "El archivo no es válido" };
    }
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
      uploadedBy: owner.id,
    });
  }

  await recordAudit({
    ownerId: owner.id,
    actorType: "owner",
    actorId: owner.id,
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
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const existing = await scoped.communications.get(id);
  if (!existing) return { error: "Registro no encontrado" };

  await scoped.communications.delete(id);
  await recordAudit({
    ownerId: owner.id,
    actorType: "owner",
    actorId: owner.id,
    action: "communication.deleted",
    entityType: "communicationLog",
    entityId: id,
    previous: existing,
  });

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}
