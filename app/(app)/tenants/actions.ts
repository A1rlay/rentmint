"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { nanoid } from "nanoid";
import { requireSession } from "@/lib/session";
import { dal } from "@/lib/dal";
import { checkMagicBytes } from "@/lib/uploads";
import { recordAudit } from "@/lib/audit";
import { fromZonedTime } from "date-fns-tz";
import {
  dueDateFor,
  computeLateFee,
  isLateFeeDue,
  parsePesosToCentavos,
  todayMX,
  formatMXN,
  TIMEZONE,
} from "@/lib/dates";

// Delegates to the same requireSession() the layout uses (lib/session.ts),
// which redirects to /login rather than throwing. The layout already
// redirects unauthenticated visitors before any of these actions are
// reachable, but a session can expire or be revoked (password change
// elsewhere calls revokeOtherSessions) while a page stays mounted in a
// tab — the next action invocation from that stale tab hits this path.
// Previously this threw a raw Error("No autenticado"), which — called
// from an already-mounted client component — surfaced as an unhandled
// promise rejection / opaque error screen instead of sending the user
// back to /login.
async function getOwner() {
  const { user } = await requireSession();
  return user;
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

  const photoFile = formData.get("photo") as File | null;
  let photoBuffer: Buffer | null = null;
  if (photoFile && photoFile.size > 0) {
    if (photoFile.size > 5 * 1024 * 1024) return { error: "La foto no puede exceder 5 MB" };
    const allowedPhotoTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedPhotoTypes.includes(photoFile.type))
      return { error: "Formato de imagen inválido (JPEG, PNG o WebP)" };
    if (!(await checkMagicBytes(photoFile, allowedPhotoTypes)))
      return { error: "El archivo no es una imagen válida" };
    photoBuffer = Buffer.from(await photoFile.arrayBuffer());
  }

  const tenant = await scoped.tenants.createWithPhoto(
    {
      name: d.name,
      address: d.address,
      phone: d.phone ?? null,
      rentAmountCentavos: parsePesosToCentavos(d.rentAmountPesos),
      rentSince: d.rentSince,
      lateFeePercent: d.lateFeePercent,
      lateFeeGraceDays: d.lateFeeGraceDays,
    },
    photoFile && photoBuffer
      ? {
          filename: photoFile.name || "photo",
          mimeType: photoFile.type,
          sizeBytes: photoBuffer.byteLength,
          content: photoBuffer,
          uploadedBy: owner.id,
        }
      : null
  );

  await recordAudit({
    ownerId: owner.id,
    actorType: "owner",
    actorId: owner.id,
    action: "tenant.created",
    entityType: "tenant",
    entityId: tenant.id,
    next: { name: d.name, address: d.address, phone: d.phone ?? null, rentSince: d.rentSince },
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

  let photoChange: {
    newPhoto: { filename: string; mimeType: string; sizeBytes: number; content: Buffer; uploadedBy: string };
    deleteOldDocumentId: string | null;
  } | null = null;

  const photoFile = formData.get("photo") as File | null;
  if (photoFile && photoFile.size > 0) {
    if (photoFile.size > 5 * 1024 * 1024) return { error: "La foto no puede exceder 5 MB" };
    const allowedPhotoTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedPhotoTypes.includes(photoFile.type))
      return { error: "Formato de imagen inválido (JPEG, PNG o WebP)" };
    if (!(await checkMagicBytes(photoFile, allowedPhotoTypes)))
      return { error: "El archivo no es una imagen válida" };

    const photoBuffer = Buffer.from(await photoFile.arrayBuffer());
    photoChange = {
      newPhoto: {
        filename: photoFile.name || "photo",
        mimeType: photoFile.type,
        sizeBytes: photoBuffer.byteLength,
        content: photoBuffer,
        uploadedBy: owner.id,
      },
      deleteOldDocumentId: existing.photoDocumentId ?? null,
    };
  }

  await scoped.tenants.updateWithPhoto(
    tenantId,
    {
      name: d.name,
      address: d.address,
      phone: d.phone ?? null,
      rentAmountCentavos: parsePesosToCentavos(d.rentAmountPesos),
      rentSince: d.rentSince,
      lateFeePercent: d.lateFeePercent,
      lateFeeGraceDays: d.lateFeeGraceDays,
    },
    photoChange
  );

  await recordAudit({
    ownerId: owner.id,
    actorType: "owner",
    actorId: owner.id,
    action: "tenant.updated",
    entityType: "tenant",
    entityId: tenantId,
    previous: {
      name: existing.name,
      address: existing.address,
      phone: existing.phone,
      rentAmountCentavos: existing.rentAmountCentavos,
      rentSince: existing.rentSince,
      lateFeePercent: existing.lateFeePercent,
      lateFeeGraceDays: existing.lateFeeGraceDays,
    },
    next: {
      name: d.name,
      address: d.address,
      phone: d.phone ?? null,
      rentAmountCentavos: parsePesosToCentavos(d.rentAmountPesos),
      rentSince: d.rentSince,
      lateFeePercent: d.lateFeePercent,
      lateFeeGraceDays: d.lateFeeGraceDays,
    },
  });

  revalidatePath(`/tenants/${tenantId}`);
  revalidatePath("/dashboard");
  redirect(`/tenants/${tenantId}`);
}

export async function archiveTenant(tenantId: string): Promise<{ ok: boolean; error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  // Mirrors restoreTenant below: don't record an audit entry (or redirect
  // as if the write happened) when it didn't. Previously this ignored the
  // return value of `archive()`, so an already-archived tenant, a wrong/
  // stale id, or a race with another tab produced a silent no-op that
  // still wrote "tenant.archived" to the audit log and redirected to
  // /dashboard as if it had succeeded.
  //
  // NOTE for frontend: ArchiveButton (app/(app)/tenants/[id]/_components/
  // archive-button.tsx) currently calls this fire-and-forget and ignores
  // the return value, so on failure the user now just stays on the page
  // with no redirect and no toast, instead of being silently redirected
  // away. Surfacing the `error` (e.g. via the existing toast helper) is a
  // small follow-up outside this pass's file scope.
  const ok = await scoped.tenants.archive(tenantId);
  if (!ok) return { ok: false, error: "Inquilino no encontrado" };

  await recordAudit({
    ownerId: owner.id,
    actorType: "owner",
    actorId: owner.id,
    action: "tenant.archived",
    entityType: "tenant",
    entityId: tenantId,
  });
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function restoreTenant(tenantId: string): Promise<{ ok: boolean }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);
  const ok = await scoped.tenants.restore(tenantId);
  if (ok) {
    await recordAudit({
      ownerId: owner.id,
      actorType: "owner",
      actorId: owner.id,
      action: "tenant.restored",
      entityType: "tenant",
      entityId: tenantId,
    });
  }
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

  const existingPayment = await scoped.payments.get(tenantId, year, month);

  const dueDate = dueDateFor(t.rentSince, year, month);
  const isLate = isLateFeeDue(dueDate, t.lateFeeGraceDays ?? 0);

  // Allow per-month rent override (e.g. historical payments at a different
  // rate, or an explicit $0 for a forgiven month). `|| t.rentAmountCentavos`
  // previously fell back to the tenant's default rent even when the owner
  // deliberately entered "0" — 0 is falsy, so the override was silently
  // discarded. An owner could never record a genuine $0 payment.
  const rentRaw = (formData.get("rentAmount") as string | null)?.trim();
  let baseAmount = t.rentAmountCentavos;
  if (rentRaw) {
    const parsedOverride = Math.round(parseFloat(rentRaw) * 100);
    if (Number.isFinite(parsedOverride) && parsedOverride >= 0) {
      baseAmount = parsedOverride;
    }
  }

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

  const payment = await scoped.payments.upsert({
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

  await recordAudit({
    ownerId: owner.id,
    actorType: "owner",
    actorId: owner.id,
    action: existingPayment ? "payment.updated" : "payment.created",
    entityType: "rentPayment",
    entityId: payment.id,
    previous: existingPayment,
    next: payment,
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

  const existingPayment = await scoped.payments.get(tenantId, year, month);
  await scoped.payments.unmark(tenantId, year, month);

  if (existingPayment) {
    await recordAudit({
      ownerId: owner.id,
      actorType: "owner",
      actorId: owner.id,
      action: "payment.unmarked",
      entityType: "rentPayment",
      entityId: existingPayment.id,
      previous: existingPayment,
    });
  }

  revalidatePath(`/tenants/${tenantId}`);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function verifyPaymentAcknowledgment(
  tenantId: string,
  year: number,
  month: number
): Promise<{ ok: boolean; error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const updated = await scoped.payments.verifyAcknowledgment(tenantId, year, month);
  if (!updated) return { ok: false, error: "Nada que verificar" };

  await recordAudit({
    ownerId: owner.id,
    actorType: "owner",
    actorId: owner.id,
    action: "payment.acknowledgment_verified",
    entityType: "rentPayment",
    entityId: updated.id,
    next: { periodYear: updated.periodYear, periodMonth: updated.periodMonth },
  });

  revalidatePath(`/tenants/${tenantId}`);
  return { ok: true };
}

export async function rejectPaymentAcknowledgment(
  tenantId: string,
  year: number,
  month: number
): Promise<{ ok: boolean; error?: string }> {
  const owner = await getOwner();
  const scoped = dal(owner.id);

  const existing = await scoped.payments.get(tenantId, year, month);
  const updated = await scoped.payments.rejectAcknowledgment(tenantId, year, month);
  if (!updated) return { ok: false, error: "Pago no encontrado" };

  await recordAudit({
    ownerId: owner.id,
    actorType: "owner",
    actorId: owner.id,
    action: "payment.acknowledgment_rejected",
    entityType: "rentPayment",
    entityId: updated.id,
    previous: existing,
  });

  revalidatePath(`/tenants/${tenantId}`);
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
