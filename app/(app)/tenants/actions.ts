"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { put, del } from "@vercel/blob";
import { nanoid } from "nanoid";
import { auth } from "@/lib/auth";
import { dal } from "@/lib/dal";
import { dueDateFor, computeLateFee, isLateFeeDue, todayMX } from "@/lib/dates";
import { parseISO } from "date-fns";

async function getOwner() {
  const hdrs = await headers();
  const session = await auth.api.getSession({ headers: hdrs });
  if (!session) throw new Error("No autenticado");
  return session.user;
}

const TenantSchema = z.object({
  name: z.string().min(1, "El nombre es requerido").max(200),
  address: z.string().min(1, "La dirección es requerida").max(500),
  rentAmountPesos: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, "Monto inválido"),
  rentSince: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
  lateFeePercent: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, "Porcentaje inválido")
    .default("0"),
  lateFeeGraceDays: z.coerce.number().int().min(0).max(31).default(0),
});

export async function createTenant(
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const raw = {
    name: formData.get("name"),
    address: formData.get("address"),
    rentAmountPesos: formData.get("rentAmountPesos"),
    rentSince: formData.get("rentSince"),
    lateFeePercent: formData.get("lateFeePercent") ?? "0",
    lateFeeGraceDays: formData.get("lateFeeGraceDays") ?? "0",
  };

  const parsed = TenantSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const d = parsed.data;
  let photoUrl: string | undefined;
  let photoBlobPath: string | undefined;

  const photoFile = formData.get("photo") as File | null;
  if (photoFile && photoFile.size > 0) {
    if (photoFile.size > 5 * 1024 * 1024) {
      return { error: "La foto no puede exceder 5 MB" };
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(photoFile.type)) {
      return { error: "Formato de imagen inválido (JPEG, PNG o WebP)" };
    }

    const ext = photoFile.type.split("/")[1];
    const tmpId = nanoid(8);
    const path = `tenants/${owner.id}/${tmpId}.${ext}`;
    const blob = await put(path, photoFile, { access: "public" });
    photoUrl = blob.url;
    photoBlobPath = blob.pathname;
  }

  const rentAmountCentavos = Math.round(parseFloat(d.rentAmountPesos) * 100);

  const tenant = await scoped.tenants.create({
    name: d.name,
    address: d.address,
    rentAmountCentavos,
    rentSince: d.rentSince,
    lateFeePercent: d.lateFeePercent,
    lateFeeGraceDays: d.lateFeeGraceDays,
    photoUrl,
    photoBlobPath,
  });

  revalidatePath("/dashboard");
  redirect(`/tenants/${tenant.id}`);
}

export async function updateTenant(
  tenantId: string,
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const existing = await scoped.tenants.get(tenantId);
  if (!existing) return { error: "Inquilino no encontrado" };

  const raw = {
    name: formData.get("name"),
    address: formData.get("address"),
    rentAmountPesos: formData.get("rentAmountPesos"),
    rentSince: formData.get("rentSince"),
    lateFeePercent: formData.get("lateFeePercent") ?? "0",
    lateFeeGraceDays: formData.get("lateFeeGraceDays") ?? "0",
  };

  const parsed = TenantSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const d = parsed.data;
  let photoUrl = existing.photoUrl ?? undefined;
  let photoBlobPath = existing.photoBlobPath ?? undefined;

  const photoFile = formData.get("photo") as File | null;
  if (photoFile && photoFile.size > 0) {
    if (photoFile.size > 5 * 1024 * 1024) {
      return { error: "La foto no puede exceder 5 MB" };
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(photoFile.type)) {
      return { error: "Formato de imagen inválido (JPEG, PNG o WebP)" };
    }

    // Delete old blob if exists
    if (existing.photoBlobPath) {
      await del(existing.photoBlobPath).catch(() => {});
    }

    const ext = photoFile.type.split("/")[1];
    const path = `tenants/${owner.id}/${tenantId}.${ext}`;
    const blob = await put(path, photoFile, { access: "public" });
    photoUrl = blob.url;
    photoBlobPath = blob.pathname;
  }

  const rentAmountCentavos = Math.round(parseFloat(d.rentAmountPesos) * 100);

  await scoped.tenants.update(tenantId, {
    name: d.name,
    address: d.address,
    rentAmountCentavos,
    rentSince: d.rentSince,
    lateFeePercent: d.lateFeePercent,
    lateFeeGraceDays: d.lateFeeGraceDays,
    photoUrl,
    photoBlobPath,
  });

  revalidatePath(`/tenants/${tenantId}`);
  revalidatePath("/dashboard");
  redirect(`/tenants/${tenantId}`);
}

export async function archiveTenant(tenantId: string): Promise<void> {
  const owner = await getOwner();
  const scoped = dal(owner.id);
  await scoped.tenants.archive(tenantId);
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function markPaymentPaid(
  tenantId: string,
  year: number,
  month: number,
  _prev: unknown,
  formData: FormData
): Promise<{ ok: boolean; error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { ok: false, error: "Inquilino no encontrado" };

  const today = todayMX();
  const dueDate = dueDateFor(t.rentSince, year, month);
  const isLate = isLateFeeDue(dueDate, t.lateFeeGraceDays ?? 0);
  const lateFeeAmount = isLate
    ? computeLateFee(t.rentAmountCentavos, t.lateFeePercent ?? "0")
    : 0;

  const noteValue = formData.get("note") as string | null;

  await scoped.payments.upsert({
    tenantId,
    periodYear: year,
    periodMonth: month,
    dueDate,
    expectedAmountCentavos: t.rentAmountCentavos,
    paidAmountCentavos: t.rentAmountCentavos + lateFeeAmount,
    paidAt: new Date(),
    lateFeeAmountCentavos: lateFeeAmount,
    lateFeePercent: t.lateFeePercent ?? "0",
    note: noteValue ?? null,
  });

  revalidatePath(`/tenants/${tenantId}`);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function unmarkPayment(
  tenantId: string,
  year: number,
  month: number
): Promise<{ ok: boolean; error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { ok: false, error: "Inquilino no encontrado" };

  await scoped.payments.unmark(tenantId, year, month);

  revalidatePath(`/tenants/${tenantId}`);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function generateInviteLink(
  tenantId: string
): Promise<{ token?: string; error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { error: "Inquilino no encontrado" };

  const token = nanoid(32);
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 30);

  await scoped.tenants.update(tenantId, {
    inviteToken: token,
    inviteExpiresAt: expiresAt,
  });

  revalidatePath(`/tenants/${tenantId}`);
  return { token };
}
