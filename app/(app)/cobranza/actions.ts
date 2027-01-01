"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fromZonedTime } from "date-fns-tz";
import { appUrl } from "@/lib/app-url";
import { requireApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import { recordAudit } from "@/lib/audit";
import { obligationsFor, accountFor, lateFeeOn, obligationName } from "@/lib/ledger";
import { joinNames } from "@/lib/pay-split";
import { reminderText, whatsappUrl, type PayInfo } from "@/lib/queue";
import {
  TIMEZONE,
  todayMX,
  formatMXN,
  parseISO,
  format,
} from "@/lib/dates";

const NOT_FOUND_PERSON = "No encontramos a esta persona. Vuelve a Cobranza y ábrela de nuevo.";
const ALREADY_REGISTERED = "Este pago ya está registrado. Actualiza la página.";
const NOT_REGISTERED = "Este pago no está registrado. Actualiza la página.";
const GENERIC_READ = "No pudimos leer este pago. Cierra la ventana e inténtalo de nuevo.";
const AMOUNT_TEXT = "Escribe el monto solo con números. Por ejemplo: 5000 o 5000.50.";
const DATE_REVIEW = "Revisa la fecha del pago.";
const DATE_FUTURE = "La fecha del pago no puede ser futura.";
const METHOD_REQUIRED = "Elige cómo te pagó.";
const ZERO_AMOUNT = "Escribe un monto mayor a cero.";

const DATE_TEXT = /^\d{4}-\d{2}-\d{2}$/;
const MONEY_TEXT = /^\d{1,7}(\.\d{1,2})?$/;
const METHODS = ["efectivo", "transferencia", "deposito", "otro"] as const;

/** Strips `$`, spaces and the thousands commas; the rest must read as pesos. */
function cleanPesos(raw: string): string {
  return raw.replace(/[$\s]/g, "").replace(/,(?=\d{3}(?!\d))/g, "");
}

/** A real calendar day, written back exactly as it was given. */
function isCalendarDate(value: string): boolean {
  const parsed = parseISO(value);
  return !Number.isNaN(parsed.getTime()) && format(parsed, "yyyy-MM-dd") === value;
}

const RegisterSchema = z.object({
  requestId: z.string().uuid(GENERIC_READ),
  tenantId: z.string().uuid(GENERIC_READ),
  reportId: z.string().uuid(GENERIC_READ).nullable(),
  dueDate: z.string().regex(DATE_TEXT, GENERIC_READ),
  receivedOn: z
    .string()
    .regex(DATE_TEXT, GENERIC_READ)
    .refine(isCalendarDate, DATE_REVIEW)
    .refine((v) => v >= "2000-01-01", DATE_REVIEW)
    .refine((v) => v <= todayMX(), DATE_FUTURE),
  amountPesos: z.string().refine((v) => MONEY_TEXT.test(cleanPesos(v)), AMOUNT_TEXT),
  method: z.enum(METHODS, { message: METHOD_REQUIRED }),
  reference: z.string().trim().max(200, GENERIC_READ).transform((v) => (v === "" ? null : v)),
  note: z.string().trim().max(1000, GENERIC_READ).transform((v) => (v === "" ? null : v)),
  chargeLateFee: z.boolean(),
  settle: z.boolean(),
});

const REGISTER_ERRORS: Record<"already-settled" | "too-much" | "not-found" | "changed", string> = {
  "already-settled": ALREADY_REGISTERED,
  "too-much": "Es más de lo que falta en este pago. Registra aquí lo que falta y el resto en el siguiente.",
  "not-found": NOT_FOUND_PERSON,
  changed: "Este pago cambió mientras lo registrabas. Actualiza la página.",
};

function revalidateOwnerViews(tenantId: string) {
  revalidatePath("/dashboard");
  revalidatePath("/tenants");
  revalidatePath("/reports");
  revalidatePath(`/tenants/${tenantId}`);
}

export async function registerPayment(input: {
  requestId: string;
  tenantId: string;
  dueDate: string;
  amountPesos: string;
  receivedOn: string;
  method: string;
  reference: string;
  note: string;
  chargeLateFee: boolean;
  settle: boolean;
  reportId: string | null;
}): Promise<
  | { ok: true; paymentId: string; settled: boolean; remainingCentavos: number; whatsappUrl: string | null }
  | { ok: false; error: string }
> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const parsed = RegisterSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = parsed.data;

  const amountCentavos = Math.round(Number(cleanPesos(d.amountPesos)) * 100);
  if (amountCentavos === 0 && !d.settle) return { ok: false, error: ZERO_AMOUNT };

  const tenant = await scoped.tenants.get(d.tenantId);
  if (!tenant) return { ok: false, error: NOT_FOUND_PERSON };

  const rows = await scoped.payments.allForTenant(tenant.id);
  const obligations = obligationsFor(tenant, rows, todayMX());
  const target = obligations.find((o) => o.dueDate === d.dueDate && o.paidAt === null);
  if (!target) return { ok: false, error: ALREADY_REGISTERED };

  const lateFeeCentavos = d.chargeLateFee ? lateFeeOn(tenant, target, d.receivedOn) : 0;

  const result = await scoped.payments.register({
    requestId: d.requestId,
    tenant,
    target,
    amountCentavos,
    lateFeeCentavos,
    settle: d.settle,
    receivedAt: fromZonedTime(`${d.receivedOn}T12:00:00`, TIMEZONE),
    method: d.method,
    reference: d.reference,
    note: d.note,
    createdBy: session.user.id,
    reportId: d.reportId,
  });
  if (!result.ok) return { ok: false, error: REGISTER_ERRORS[result.reason] };

  const { payment, replayed } = result;
  const settled = payment.paidAt !== null;
  const paidCentavos = payment.paidAmountCentavos ?? 0;

  if (!replayed) {
    await recordAudit({
      orgId: session.orgId,
      actorType: "owner",
      actorId: session.user.id,
      action: "payment.abono",
      entityType: "rentPayment",
      entityId: payment.id,
      next: {
        amountCentavos,
        totalPaidCentavos: paidCentavos,
        settled,
        dueDate: payment.dueDate,
        periodYear: payment.periodYear,
        periodMonth: payment.periodMonth,
      },
    });
  }

  const remainingCentavos = settled
    ? 0
    : payment.expectedAmountCentavos + payment.lateFeeAmountCentavos - paidCentavos;

  let url: string | null = null;
  if (tenant.phone) {
    const first = tenant.name.trim().split(/\s+/)[0];
    const status = settled ? "¡Gracias!" : `Falta cubrir ${formatMXN(remainingCentavos)}.`;
    let text = `Hola ${first}, recibí tu pago de ${formatMXN(amountCentavos)}. ${status}`;
    if (settled && tenant.inviteToken !== null && tenant.inviteRevokedAt === null) {
      text += `\n\nTu recibo: ${await appUrl()}/recibo/${payment.id}?token=${tenant.inviteToken}`;
    }
    url = whatsappUrl(tenant.phone, text);
  }

  revalidateOwnerViews(tenant.id);
  return { ok: true, paymentId: payment.id, settled, remainingCentavos, whatsappUrl: url };
}

/**
 * One transfer over several obligations: each part is registered on its own,
 * one after the other. Stops at the first failure and says how many were done.
 */
export async function registerPayments(input: {
  tenantId: string;
  receivedOn: string;
  method: string;
  reference: string;
  note: string;
  reportId: string | null;
  parts: { requestId: string; dueDate: string; amountPesos: string; chargeLateFee: boolean }[];
}): Promise<
  | {
      ok: true;
      payments: { paymentId: string; dueDate: string; settled: boolean; remainingCentavos: number }[];
      whatsappUrl: string | null;
    }
  | { ok: false; error: string; registered: number }
> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const { parts } = input;
  const distinct = (values: string[]): boolean => new Set(values).size === values.length;
  if (
    parts.length < 1 ||
    parts.length > 24 ||
    !distinct(parts.map((p) => p.dueDate)) ||
    !distinct(parts.map((p) => p.requestId))
  ) {
    return { ok: false, error: GENERIC_READ, registered: 0 };
  }

  const payments: { paymentId: string; dueDate: string; settled: boolean; remainingCentavos: number }[] = [];
  let singleUrl: string | null = null;
  for (const [index, part] of parts.entries()) {
    const result = await registerPayment({
      requestId: part.requestId,
      tenantId: input.tenantId,
      dueDate: part.dueDate,
      amountPesos: part.amountPesos,
      receivedOn: input.receivedOn,
      method: input.method,
      reference: input.reference,
      note: input.note,
      chargeLateFee: part.chargeLateFee,
      settle: false,
      reportId: index === 0 ? input.reportId : null,
    });
    if (!result.ok) {
      const registered = payments.length;
      const error =
        registered > 0
          ? `Se registraron ${registered} de ${parts.length} pagos. Actualiza la página antes de seguir.`
          : result.error;
      return { ok: false, error, registered };
    }
    if (index === 0) singleUrl = result.whatsappUrl;
    payments.push({
      paymentId: result.paymentId,
      dueDate: part.dueDate,
      settled: result.settled,
      remainingCentavos: result.remainingCentavos,
    });
  }

  if (parts.length === 1) return { ok: true, payments, whatsappUrl: singleUrl };

  const tenant = await scoped.tenants.get(input.tenantId);
  if (!tenant || !tenant.phone) return { ok: true, payments, whatsappUrl: null };

  const rows = await scoped.payments.allForTenant(tenant.id);
  const obligations = obligationsFor(tenant, rows, todayMX());
  const nameOf = (dueDate: string): string => {
    const found = obligations.find((o) => o.dueDate === dueDate);
    return found
      ? obligationName(found, tenant.paymentCount)
      : obligationName({ numero: null, periodYear: null, periodMonth: null, dueDate }, null);
  };

  const total = parts.reduce(
    (sum, p) => sum + Math.round(Number(cleanPesos(p.amountPesos)) * 100),
    0
  );
  const named = payments.map((p) => ({ ...p, name: nameOf(p.dueDate) }));
  const settledNames = named.filter((p) => p.settled).map((p) => p.name);
  const last = named[named.length - 1];

  const first = tenant.name.trim().split(/\s+/)[0];
  let text = `Hola ${first}, recibí tu pago de ${formatMXN(total)}.`;
  if (settledNames.length > 0) text += ` Cubre ${joinNames(settledNames)}.`;
  if (!last.settled) {
    text += ` Falta cubrir ${formatMXN(last.remainingCentavos)} de ${last.name}.`;
  }
  text += " ¡Gracias!";
  if (tenant.inviteToken !== null && tenant.inviteRevokedAt === null) {
    text += `\n\nTus recibos: ${await appUrl()}/portal/${tenant.inviteToken}`;
  }

  return { ok: true, payments, whatsappUrl: whatsappUrl(tenant.phone, text) };
}

export async function undoPayment(
  tenantId: string,
  paymentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const existing = await scoped.payments.getById(paymentId);
  if (!existing || existing.tenantId !== tenantId) return { ok: false, error: NOT_REGISTERED };

  const result = await scoped.payments.undo(paymentId);
  if (!result.ok) return { ok: false, error: NOT_REGISTERED };

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "payment.undone",
    entityType: "rentPayment",
    entityId: paymentId,
    previous: result.previous,
    next: { voidedReceipt: result.voidedReceipt },
  });

  revalidateOwnerViews(tenantId);
  return { ok: true };
}

export async function rejectReport(
  reportId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const report = await scoped.paymentReports.reject(reportId, session.user.id);
  if (!report) return { ok: false, error: "Este aviso ya se atendió. Actualiza la página." };

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "payment.report_rejected",
    entityType: "tenant",
    entityId: report.tenantId,
    next: { amountCentavos: report.amountCentavos },
  });

  revalidateOwnerViews(report.tenantId);
  return { ok: true };
}

export async function openReminder(
  tenantId: string
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const tenant = await scoped.tenants.get(tenantId);
  if (!tenant) return { ok: false, error: NOT_FOUND_PERSON };
  if (!tenant.phone) {
    return { ok: false, error: "Falta su teléfono. Agrégalo en Editar para poder escribirle por WhatsApp." };
  }

  const today = todayMX();
  const rows = await scoped.payments.allForTenant(tenant.id);
  const account = accountFor(tenant, rows, today);
  const lateFeeCentavos = account.overdue.reduce(
    (sum, o) => (o.lateFeeCentavos === 0 ? sum + lateFeeOn(tenant, o, today) : sum),
    0
  );

  const base = await appUrl();
  const portalUrl =
    tenant.inviteToken !== null && tenant.inviteRevokedAt === null
      ? `${base}/portal/${tenant.inviteToken}`
      : null;

  const pay: PayInfo = {
    bank: session.org.payBank,
    holder: session.org.payHolder,
    clabe: session.org.payClabe,
    note: session.org.payNote,
  };

  const text = reminderText({
    name: tenant.name,
    businessName: session.org.name,
    account,
    today,
    portalUrl,
    pay,
    lateFeeCentavos,
  });

  await recordAudit({
    orgId: session.orgId,
    actorType: "owner",
    actorId: session.user.id,
    action: "reminder.opened",
    entityType: "tenant",
    entityId: tenant.id,
  });

  revalidatePath("/dashboard");
  revalidatePath(`/tenants/${tenant.id}`);
  return { ok: true, url: whatsappUrl(tenant.phone, text) };
}
