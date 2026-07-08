"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { put, del } from "@vercel/blob";
import { nanoid } from "nanoid";
import { auth } from "@/lib/auth";
import { dal } from "@/lib/dal";
import { checkMagicBytes } from "@/lib/uploads";
import { fromZonedTime } from "date-fns-tz";
import {
  dueDateFor,
  computeLateFee,
  isLateFeeDue,
  parsePesosToCentavos,
  todayMX,
  formatMXN,
  format,
  parseISO,
  TIMEZONE,
} from "@/lib/dates";

async function getOwner() {
  const hdrs = await headers();
  const session = await auth.api.getSession({ headers: hdrs });
  if (!session) throw new Error("No autenticado");
  return session.user;
}

const TenantSchema = z.object({
  name: z.string().min(1, "El nombre es requerido").max(200),
  address: z.string().min(1, "La dirección es requerida").max(500),
  phone: z.string().max(30).optional(),
  rentAmountPesos: z.string().regex(/^\d+(\.\d{1,2})?$/, "Monto inválido"),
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
    phone: (formData.get("phone") as string) || undefined,
    rentAmountPesos: formData.get("rentAmountPesos"),
    rentSince: formData.get("rentSince"),
    lateFeePercent: formData.get("lateFeePercent") ?? "0",
    lateFeeGraceDays: formData.get("lateFeeGraceDays") ?? "0",
  };

  const parsed = TenantSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const d = parsed.data;
  let photoUrl: string | undefined;
  let photoBlobPath: string | undefined;

  const photoFile = formData.get("photo") as File | null;
  if (photoFile && photoFile.size > 0) {
    if (photoFile.size > 5 * 1024 * 1024) return { error: "La foto no puede exceder 5 MB" };
    const allowedPhotoTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedPhotoTypes.includes(photoFile.type))
      return { error: "Formato de imagen inválido (JPEG, PNG o WebP)" };
    if (!(await checkMagicBytes(photoFile, allowedPhotoTypes)))
      return { error: "El archivo no es una imagen válida" };

    const ext = photoFile.type.split("/")[1];
    const path = `tenants/${owner.id}/${nanoid(8)}.${ext}`;
    const blob = await put(path, photoFile, { access: "public" });
    photoUrl = blob.url;
    photoBlobPath = blob.pathname;
  }

  const tenant = await scoped.tenants.create({
    name: d.name,
    address: d.address,
    phone: d.phone ?? null,
    rentAmountCentavos: parsePesosToCentavos(d.rentAmountPesos),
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
    phone: (formData.get("phone") as string) || undefined,
    rentAmountPesos: formData.get("rentAmountPesos"),
    rentSince: formData.get("rentSince"),
    lateFeePercent: formData.get("lateFeePercent") ?? "0",
    lateFeeGraceDays: formData.get("lateFeeGraceDays") ?? "0",
  };

  const parsed = TenantSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const d = parsed.data;
  let photoUrl = existing.photoUrl ?? undefined;
  let photoBlobPath = existing.photoBlobPath ?? undefined;

  const photoFile = formData.get("photo") as File | null;
  if (photoFile && photoFile.size > 0) {
    if (photoFile.size > 5 * 1024 * 1024) return { error: "La foto no puede exceder 5 MB" };
    const allowedPhotoTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedPhotoTypes.includes(photoFile.type))
      return { error: "Formato de imagen inválido (JPEG, PNG o WebP)" };
    if (!(await checkMagicBytes(photoFile, allowedPhotoTypes)))
      return { error: "El archivo no es una imagen válida" };

    if (existing.photoBlobPath) await del(existing.photoBlobPath).catch(() => {});

    const ext = photoFile.type.split("/")[1];
    const path = `tenants/${owner.id}/${tenantId}.${ext}`;
    const blob = await put(path, photoFile, { access: "public" });
    photoUrl = blob.url;
    photoBlobPath = blob.pathname;
  }

  await scoped.tenants.update(tenantId, {
    name: d.name,
    address: d.address,
    phone: d.phone ?? null,
    rentAmountCentavos: parsePesosToCentavos(d.rentAmountPesos),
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

  // Delete photo blob (B7)
  const existing = await scoped.tenants.get(tenantId);
  if (existing?.photoBlobPath) await del(existing.photoBlobPath).catch(() => {});

  await scoped.tenants.archive(tenantId);
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function restoreTenant(tenantId: string): Promise<{ ok: boolean }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);
  const ok = await scoped.tenants.restore(tenantId);
  revalidatePath("/tenants/archived");
  revalidatePath("/dashboard");
  return { ok };
}

export async function markPaymentPaid(
  tenantId: string,
  year: number,
  month: number,
  _prev: unknown,
  formData: FormData
): Promise<{ ok: boolean; error?: string }> {
  if (!Number.isInteger(year) || year < 2000 || year > 2100)
    return { ok: false, error: "Período inválido" };
  if (!Number.isInteger(month) || month < 1 || month > 12)
    return { ok: false, error: "Período inválido" };

  const owner = await getOwner();
  const scoped = dal(owner.id);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { ok: false, error: "Inquilino no encontrado" };

  const dueDate = dueDateFor(t.rentSince, year, month);
  const isLate = isLateFeeDue(dueDate, t.lateFeeGraceDays ?? 0);

  // Allow per-month rent override (e.g. historical payments at a different rate)
  const rentRaw = (formData.get("rentAmount") as string | null)?.trim();
  const baseAmount =
    rentRaw
      ? Math.max(0, Math.round(parseFloat(rentRaw) * 100)) || t.rentAmountCentavos
      : t.rentAmountCentavos;

  const lateFeeAmount = isLate
    ? computeLateFee(baseAmount, t.lateFeePercent ?? "0")
    : 0;

  const VALID_METHODS = new Set(["efectivo", "transferencia", "deposito", "otro"]);
  const paymentMethodRaw = (formData.get("paymentMethod") as string | null) || null;
  const paymentMethod =
    paymentMethodRaw && VALID_METHODS.has(paymentMethodRaw) ? paymentMethodRaw : null;
  const paymentReference =
    ((formData.get("paymentReference") as string | null) || "").slice(0, 200) || null;
  const noteValue =
    ((formData.get("note") as string | null) || "").slice(0, 1000) || null;

  // Use the owner-supplied payment date; fall back to now.
  // Parse as noon Mexico City time so wasOnTime() compares correctly.
  const paymentDateStr = (formData.get("paymentDate") as string | null)?.trim();
  const paidAt =
    paymentDateStr && /^\d{4}-\d{2}-\d{2}$/.test(paymentDateStr)
      ? fromZonedTime(`${paymentDateStr}T12:00:00`, TIMEZONE)
      : new Date();

  await scoped.payments.upsert({
    tenantId,
    periodYear: year,
    periodMonth: month,
    dueDate,
    expectedAmountCentavos: baseAmount,
    paidAmountCentavos: baseAmount + lateFeeAmount,
    paidAt,
    lateFeeAmountCentavos: lateFeeAmount,
    lateFeePercent: t.lateFeePercent ?? "0",
    paymentMethod,
    paymentReference,
    note: noteValue,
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

  await scoped.tenants.update(tenantId, { inviteToken: token, inviteExpiresAt: expiresAt });

  revalidatePath(`/tenants/${tenantId}`);
  return { token };
}

const MESES_ES = [
  "enero","febrero","marzo","abril","mayo","junio",
  "julio","agosto","septiembre","octubre","noviembre","diciembre",
];

export async function getWhatsAppReminderUrl(
  tenantId: string
): Promise<{ url?: string; error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const t = await scoped.tenants.get(tenantId);
  if (!t) return { error: "Inquilino no encontrado" };
  if (!t.phone) return { error: "El inquilino no tiene número de teléfono registrado" };

  // Derive the app's public URL from the incoming request headers so the
  // portal link is always absolute, regardless of whether NEXT_PUBLIC_APP_URL is set.
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host") ?? "";
  const proto = hdrs.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? `${proto}://${host}`;

  const today = todayMX();
  const [todayYear, todayMonth] = today.split("-").map(Number);
  const dueDate = dueDateFor(t.rentSince, todayYear, todayMonth);

  // Parse the date string directly to avoid timezone issues with Date methods.
  const [dueYear, dueMo, dueDay] = dueDate.split("-").map(Number);
  const dueDateLabel = `${dueDay} de ${MESES_ES[dueMo - 1]} de ${dueYear}`;

  const total = formatMXN(t.rentAmountCentavos);
  const portalLine =
    t.inviteToken && t.inviteExpiresAt && t.inviteExpiresAt > new Date()
      ? `\n\nVe tu historial de pagos: ${appUrl}/portal/${t.inviteToken}`
      : "";

  const message = `Hola ${t.name},\n\nEste es un recordatorio de que tu renta de ${total} vence el ${dueDateLabel}.\n\nCualquier duda estoy a tus órdenes.${portalLine}`;
  const phone = t.phone.replace(/\D/g, "");

  return { url: `https://wa.me/${phone}?text=${encodeURIComponent(message)}` };
}
