"use server";

import { revalidatePath } from "next/cache";
import { requireApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import { parsePesosToCentavos } from "@/lib/dates";
import { checkMagicBytes } from "@/lib/uploads";
import { recordAudit } from "@/lib/audit";

const ALLOWED_DOC_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const VALID_CATEGORIES = new Set([
  "lease",
  "amendment",
  "inventory",
  "move_in_inspection",
  "move_out_inspection",
]);


export async function saveLease(
  tenantId: string,
  leaseId: string | null,
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { error: "No encontramos este registro. Puede que se haya archivado; vuelve al inicio y ábrelo de nuevo." };

  const startDate = (formData.get("startDate") as string)?.trim();
  const endDateRaw = (formData.get("endDate") as string)?.trim();
  const rentRaw = (formData.get("monthlyRentPesos") as string)?.trim();
  const depositRaw = (formData.get("depositPesos") as string)?.trim();
  const notes = ((formData.get("notes") as string) || "").slice(0, 2000) || null;

  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    return { error: "Elige la fecha de inicio en el calendario del campo." };
  }
  const endDate = endDateRaw && /^\d{4}-\d{2}-\d{2}$/.test(endDateRaw) ? endDateRaw : null;
  if (!rentRaw) return { error: "Escribe el monto mensual del contrato." };

  let monthlyRentCentavos: number;
  try {
    monthlyRentCentavos = parsePesosToCentavos(rentRaw);
  } catch {
    return { error: "Escribe el monto mensual solo con números, sin comas ni signo de pesos." };
  }

  let depositCentavos: number | null = null;
  if (depositRaw) {
    try {
      depositCentavos = parsePesosToCentavos(depositRaw);
    } catch {
      return { error: "Escribe el depósito solo con números, sin comas ni signo de pesos." };
    }
  }

  if (leaseId) {
    const existing = await scoped.leases.get(leaseId);
    if (!existing) return { error: "No encontramos este contrato. Actualiza la página e inténtalo de nuevo." };
    await scoped.leases.update(leaseId, {
      startDate,
      endDate,
      monthlyRentCentavos,
      depositCentavos,
      notes,
    });
    await recordAudit({
      orgId: session.orgId,
      actorType: "owner",
      actorId: session.user.id,
      action: "lease.updated",
      entityType: "lease",
      entityId: leaseId,
      previous: existing,
      next: { startDate, endDate, monthlyRentCentavos, depositCentavos, notes },
    });
  } else {
    const created = await scoped.leases.create({
      tenantId,
      startDate,
      endDate,
      monthlyRentCentavos,
      depositCentavos,
      notes,
      status: "active",
    });
    await recordAudit({
      orgId: session.orgId,
      actorType: "owner",
      actorId: session.user.id,
      action: "lease.created",
      entityType: "lease",
      entityId: created.id,
      next: created,
    });
  }

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}

export async function renewLease(
  tenantId: string,
  currentLeaseId: string,
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const current = await scoped.leases.get(currentLeaseId);
  if (!current) return { error: "No encontramos este contrato. Actualiza la página e inténtalo de nuevo." };

  const startDate = (formData.get("startDate") as string)?.trim();
  const endDateRaw = (formData.get("endDate") as string)?.trim();
  const rentRaw = (formData.get("monthlyRentPesos") as string)?.trim();
  const depositRaw = (formData.get("depositPesos") as string)?.trim();

  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    return { error: "Elige la fecha de inicio en el calendario del campo." };
  }
  const endDate = endDateRaw && /^\d{4}-\d{2}-\d{2}$/.test(endDateRaw) ? endDateRaw : null;
  if (!rentRaw) return { error: "Escribe el monto mensual del contrato." };

  let monthlyRentCentavos: number;
  try {
    monthlyRentCentavos = parsePesosToCentavos(rentRaw);
  } catch {
    return { error: "Escribe el monto mensual solo con números, sin comas ni signo de pesos." };
  }
  let depositCentavos: number | null = current.depositCentavos;
  if (depositRaw) {
    try {
      depositCentavos = parsePesosToCentavos(depositRaw);
    } catch {
      return { error: "Escribe el depósito solo con números, sin comas ni signo de pesos." };
    }
  }

  await scoped.leases.update(currentLeaseId, { status: "renewed" });
  const created = await scoped.leases.create({
    tenantId,
    startDate,
    endDate,
    monthlyRentCentavos,
    depositCentavos,
    status: "active",
  });

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "lease.renewed",
    entityType: "lease",
    entityId: created.id,
    previous: current,
    next: created,
  });

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}

export async function terminateLease(
  tenantId: string,
  leaseId: string
): Promise<{ error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const existing = await scoped.leases.get(leaseId);
  if (!existing) return { error: "No encontramos este contrato. Actualiza la página e inténtalo de nuevo." };

  await scoped.leases.update(leaseId, { status: "terminated" });
  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "lease.terminated",
    entityType: "lease",
    entityId: leaseId,
    previous: existing,
  });

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}

export async function uploadLeaseDocument(
  tenantId: string,
  leaseId: string | null,
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { error: "No encontramos este registro. Puede que se haya archivado; vuelve al inicio y ábrelo de nuevo." };

  const category = (formData.get("category") as string) || "";
  if (!VALID_CATEGORIES.has(category)) return { error: "Elige qué tipo de documento es." };

  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { error: "Elige el archivo que quieres adjuntar." };
  if (file.size > 15 * 1024 * 1024) return { error: "El archivo pesa más de 15 MB. Elige uno más ligero." };
  if (!ALLOWED_DOC_TYPES.includes(file.type)) {
    return { error: "Ese tipo de archivo no se puede adjuntar. Usa un PDF o una imagen JPEG, PNG o WebP." };
  }
  if (!(await checkMagicBytes(file, ALLOWED_DOC_TYPES))) {
    return { error: "No pudimos leer ese archivo; puede estar dañado. Prueba con otro." };
  }

  // A signed contract can be uploaded before the structured lease terms
  // (dates, rent, deposit) are entered — fall back to the tenant itself
  // as the parent record in that case.
  const buffer = Buffer.from(await file.arrayBuffer());
  const doc = await scoped.documents.create({
    tenantId,
    category,
    relatedType: leaseId ? "lease" : "tenant",
    relatedId: leaseId ?? tenantId,
    filename: file.name || category,
    mimeType: file.type,
    sizeBytes: buffer.byteLength,
    content: buffer,
    uploadedBy: session.user.id,
  });

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "lease.document_uploaded",
    entityType: leaseId ? "lease" : "tenant",
    entityId: leaseId ?? tenantId,
    next: { documentId: doc.id, category, filename: doc.filename },
  });

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}

export async function deleteLeaseDocument(
  tenantId: string,
  documentId: string
): Promise<{ error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const existing = await scoped.documents.get(documentId);
  if (!existing) return { error: "No encontramos este documento; puede que ya se haya eliminado. Actualiza la página." };

  await scoped.documents.delete(documentId);
  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "lease.document_deleted",
    entityType: "lease",
    entityId: existing.relatedId ?? documentId,
    previous: { documentId, category: existing.category, filename: existing.filename },
  });

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}
