"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { put, del } from "@vercel/blob";
import { nanoid } from "nanoid";
import { auth } from "@/lib/auth";
import { dal } from "@/lib/dal";
import { parsePesosToCentavos } from "@/lib/dates";
import { checkMagicBytes } from "@/lib/uploads";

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

  let imageUrl: string | undefined;
  let imageBlobPath: string | undefined;

  const imageFile = formData.get("image") as File | null;
  if (imageFile && imageFile.size > 0) {
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return { error: "El almacenamiento de imágenes no está configurado (BLOB_READ_WRITE_TOKEN)" };
    }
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

    const ext = imageFile.type === "application/pdf" ? "pdf" : imageFile.type.split("/")[1];
    const path = `bills/${owner.id}/${tenantId}/${nanoid(8)}.${ext}`;
    const blob = await put(path, imageFile, { access: "public" });
    imageUrl = blob.url;
    imageBlobPath = blob.pathname;
  }

  const billTypeRow = await scoped.billTypes.findOrCreate(typeName);

  await scoped.bills.create({
    tenantId,
    billTypeId: billTypeRow.id,
    periodYear: periodYear as number | undefined,
    periodMonth: periodMonth as number | undefined,
    amountCentavos,
    imageUrl,
    imageBlobPath,
    note: note || null,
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

  if (existing.imageBlobPath) {
    await del(existing.imageBlobPath).catch(() => {});
  }

  await scoped.bills.delete(billId);
  revalidatePath(`/tenants/${tenantId}`);
  return {};
}
