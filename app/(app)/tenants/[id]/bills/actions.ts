"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { dal } from "@/lib/dal";
import { parsePesosToCentavos } from "@/lib/dates";
import { checkMagicBytes } from "@/lib/uploads";
import { recordAudit } from "@/lib/audit";

async function getOwner() {
  const hdrs = await headers();
  const session = await auth.api.getSession({ headers: hdrs });
  if (!session) throw new Error("No autenticado");
  return session.user;
}

export async function createBill(
  tenantId: string,
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { error: "Inquilino no encontrado" };

  const typeName = (formData.get("typeName") as string)?.trim();
  if (!typeName) return { error: "El tipo de recibo es requerido" };

  const yearRaw = formData.get("periodYear") as string;
  const monthRaw = formData.get("periodMonth") as string;
  const amountRaw = formData.get("amountPesos") as string;
  const note = formData.get("note") as string | null;

  const periodYear = yearRaw ? parseInt(yearRaw, 10) : null;
  const periodMonth = monthRaw ? parseInt(monthRaw, 10) : null;

  if ((periodYear !== null && isNaN(periodYear)) || (periodMonth !== null && isNaN(periodMonth))) {
    return { error: "Período inválido" };
  }

  const amountCentavos =
    amountRaw && amountRaw.trim() ? parsePesosToCentavos(amountRaw) : null;

  if (amountCentavos !== null && isNaN(amountCentavos)) {
    return { error: "Monto inválido" };
  }

  const imageFile = formData.get("image") as File | null;
  let imageBuffer: Buffer | null = null;
  if (imageFile && imageFile.size > 0) {
    if (imageFile.size > 10 * 1024 * 1024) {
      return { error: "La imagen no puede exceder 10 MB" };
    }
    const allowedBillTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowedBillTypes.includes(imageFile.type)) {
      return { error: "Formato inválido (JPEG, PNG, WebP o PDF)" };
    }
    if (!(await checkMagicBytes(imageFile, allowedBillTypes))) {
      return { error: "El archivo no es una imagen o PDF válido" };
    }
    imageBuffer = Buffer.from(await imageFile.arrayBuffer());
  }

  const billTypeRow = await scoped.billTypes.findOrCreate(typeName);

  const bill = await scoped.bills.create({
    tenantId,
    billTypeId: billTypeRow.id,
    periodYear: periodYear as number | undefined,
    periodMonth: periodMonth as number | undefined,
    amountCentavos,
    note: note || null,
  });

  if (imageFile && imageBuffer) {
    const doc = await scoped.documents.create({
      tenantId,
      category: "bill_attachment",
      relatedType: "bill",
      relatedId: bill.id,
      filename: imageFile.name || "recibo",
      mimeType: imageFile.type,
      sizeBytes: imageBuffer.byteLength,
      content: imageBuffer,
      uploadedBy: owner.id,
    });
    await scoped.bills.update(bill.id, { imageDocumentId: doc.id });
  }

  await recordAudit({
    ownerId: owner.id,
    actorType: "owner",
    actorId: owner.id,
    action: "bill.created",
    entityType: "bill",
    entityId: bill.id,
    next: { typeName, periodYear, periodMonth, amountCentavos, note: note || null },
  });

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}

export async function updateBill(
  tenantId: string,
  billId: string,
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const existing = await scoped.bills.get(billId);
  if (!existing) return { error: "Recibo no encontrado" };

  const typeName = (formData.get("typeName") as string)?.trim();
  if (!typeName) return { error: "El tipo de recibo es requerido" };

  const yearRaw = formData.get("periodYear") as string;
  const monthRaw = formData.get("periodMonth") as string;
  const amountRaw = formData.get("amountPesos") as string;
  const note = formData.get("note") as string | null;

  const periodYear = yearRaw ? parseInt(yearRaw, 10) : null;
  const periodMonth = monthRaw ? parseInt(monthRaw, 10) : null;

  if ((periodYear !== null && isNaN(periodYear)) || (periodMonth !== null && isNaN(periodMonth))) {
    return { error: "Período inválido" };
  }

  const amountCentavos =
    amountRaw && amountRaw.trim() ? parsePesosToCentavos(amountRaw) : null;

  if (amountCentavos !== null && isNaN(amountCentavos)) {
    return { error: "Monto inválido" };
  }

  let imageDocumentId = existing.imageDocumentId;
  const imageFile = formData.get("image") as File | null;
  if (imageFile && imageFile.size > 0) {
    if (imageFile.size > 10 * 1024 * 1024) {
      return { error: "La imagen no puede exceder 10 MB" };
    }
    const allowedBillTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowedBillTypes.includes(imageFile.type)) {
      return { error: "Formato inválido (JPEG, PNG, WebP o PDF)" };
    }
    if (!(await checkMagicBytes(imageFile, allowedBillTypes))) {
      return { error: "El archivo no es una imagen o PDF válido" };
    }
    const imageBuffer = Buffer.from(await imageFile.arrayBuffer());
    const doc = await scoped.documents.create({
      tenantId,
      category: "bill_attachment",
      relatedType: "bill",
      relatedId: billId,
      filename: imageFile.name || "recibo",
      mimeType: imageFile.type,
      sizeBytes: imageBuffer.byteLength,
      content: imageBuffer,
      uploadedBy: owner.id,
    });
    if (existing.imageDocumentId) await scoped.documents.delete(existing.imageDocumentId);
    imageDocumentId = doc.id;
  }

  const billTypeRow = await scoped.billTypes.findOrCreate(typeName);

  await scoped.bills.update(billId, {
    billTypeId: billTypeRow.id,
    periodYear,
    periodMonth,
    amountCentavos,
    note: note || null,
    imageDocumentId,
  });

  await recordAudit({
    ownerId: owner.id,
    actorType: "owner",
    actorId: owner.id,
    action: "bill.updated",
    entityType: "bill",
    entityId: billId,
    previous: existing,
    next: { typeName, periodYear, periodMonth, amountCentavos, note: note || null },
  });

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}

export async function toggleBillPaid(
  tenantId: string,
  billId: string,
  currentlyPaid: boolean
): Promise<{ error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const ok = currentlyPaid
    ? await scoped.bills.markUnpaid(billId)
    : await scoped.bills.markPaid(billId);

  if (!ok) return { error: "Recibo no encontrado" };

  await recordAudit({
    ownerId: owner.id,
    actorType: "owner",
    actorId: owner.id,
    action: "bill.updated",
    entityType: "bill",
    entityId: billId,
    previous: { paid: currentlyPaid },
    next: { paid: !currentlyPaid },
  });

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}

export async function deleteBill(
  tenantId: string,
  billId: string
): Promise<{ error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const existing = await scoped.bills.get(billId);
  if (!existing) return { error: "Recibo no encontrado" };

  await scoped.bills.delete(billId);
  if (existing.imageDocumentId) {
    await scoped.documents.delete(existing.imageDocumentId);
  }

  await recordAudit({
    ownerId: owner.id,
    actorType: "owner",
    actorId: owner.id,
    action: "bill.deleted",
    entityType: "bill",
    entityId: billId,
    previous: existing,
  });

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}
