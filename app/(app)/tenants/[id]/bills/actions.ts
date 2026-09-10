"use server";

import { revalidatePath } from "next/cache";
import { requireApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import { parsePesosToCentavos } from "@/lib/dates";
import { checkMagicBytes } from "@/lib/uploads";
import { recordAudit } from "@/lib/audit";


export async function createBill(
  tenantId: string,
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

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

  // parsePesosToCentavos throws on invalid input rather than returning NaN
  // — the `isNaN(amountCentavos)` check below it was dead code that could
  // never run, since an invalid amountRaw threw before reaching it,
  // propagating as an unhandled error (raw 500) instead of the intended
  // "Monto inválido" message. Wrapped to match the pattern already used in
  // lease/actions.ts's saveLease/renewLease.
  let amountCentavos: number | null = null;
  if (amountRaw && amountRaw.trim()) {
    try {
      amountCentavos = parsePesosToCentavos(amountRaw);
    } catch {
      return { error: "Monto inválido" };
    }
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

  const bill = await scoped.bills.createWithImage(
    {
      tenantId,
      billTypeId: billTypeRow.id,
      periodYear: periodYear as number | undefined,
      periodMonth: periodMonth as number | undefined,
      amountCentavos,
      note: note || null,
    },
    imageFile && imageBuffer
      ? {
          filename: imageFile.name || "recibo",
          mimeType: imageFile.type,
          sizeBytes: imageBuffer.byteLength,
          content: imageBuffer,
          uploadedBy: session.user.id,
        }
      : null
  );

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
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
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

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

  // See createBill above for why this is wrapped in try/catch.
  let amountCentavos: number | null = null;
  if (amountRaw && amountRaw.trim()) {
    try {
      amountCentavos = parsePesosToCentavos(amountRaw);
    } catch {
      return { error: "Monto inválido" };
    }
  }

  let imageChange: {
    newImage: { filename: string; mimeType: string; sizeBytes: number; content: Buffer; uploadedBy: string };
    deleteOldDocumentId: string | null;
  } | null = null;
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
    imageChange = {
      newImage: {
        filename: imageFile.name || "recibo",
        mimeType: imageFile.type,
        sizeBytes: imageBuffer.byteLength,
        content: imageBuffer,
        uploadedBy: session.user.id,
      },
      deleteOldDocumentId: existing.imageDocumentId ?? null,
    };
  }

  const billTypeRow = await scoped.billTypes.findOrCreate(typeName);

  await scoped.bills.updateWithImage(
    billId,
    {
      billTypeId: billTypeRow.id,
      periodYear,
      periodMonth,
      amountCentavos,
      note: note || null,
    },
    imageChange
  );

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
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
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const ok = currentlyPaid
    ? await scoped.bills.markUnpaid(billId)
    : await scoped.bills.markPaid(billId);

  if (!ok) return { error: "Recibo no encontrado" };

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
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
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const existing = await scoped.bills.get(billId);
  if (!existing) return { error: "Recibo no encontrado" };

  await scoped.bills.delete(billId);
  if (existing.imageDocumentId) {
    await scoped.documents.delete(existing.imageDocumentId);
  }

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "bill.deleted",
    entityType: "bill",
    entityId: billId,
    previous: existing,
  });

  revalidatePath(`/tenants/${tenantId}`);
  return {};
}
