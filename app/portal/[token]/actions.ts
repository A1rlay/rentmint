"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createPaymentReportByToken } from "@/lib/dal";
import { recordAudit } from "@/lib/audit";
import { parseISO, format, todayMX } from "@/lib/dates";

const GENERIC_READ = "No pudimos leer este pago. Cierra la ventana e inténtalo de nuevo.";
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

const ReportSchema = z.object({
  amount: z
    .string()
    .refine((v) => MONEY_TEXT.test(cleanPesos(v)), "Escribe el monto solo con números. Por ejemplo: 5000 o 5000.50."),
  paidOn: z
    .string()
    .regex(DATE_TEXT, GENERIC_READ)
    .refine(isCalendarDate, "Revisa la fecha del pago.")
    .refine((v) => v >= "2000-01-01", "Revisa la fecha del pago.")
    .refine((v) => v <= todayMX(), "La fecha del pago no puede ser futura."),
  method: z.enum(METHODS, { message: "Elige cómo pagaste." }),
  reference: z.string().trim().max(200, GENERIC_READ).transform((v) => (v === "" ? null : v)),
});

function formText(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

export async function reportPayment(
  token: string,
  _prev: unknown,
  formData: FormData
): Promise<{ ok?: boolean; error?: string }> {
  const parsed = ReportSchema.safeParse({
    amount: formText(formData, "amount"),
    paidOn: formText(formData, "paidOn"),
    method: formText(formData, "method"),
    reference: formText(formData, "reference"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  const amountCentavos = Math.round(Number(cleanPesos(d.amount)) * 100);
  if (amountCentavos === 0) return { error: "Escribe un monto mayor a cero." };

  const result = await createPaymentReportByToken(token, {
    amountCentavos,
    paidOn: d.paidOn,
    method: d.method,
    reference: d.reference,
  });
  if (!result.ok) {
    if (result.reason === "not-found") return { error: "Este enlace ya no funciona. Pide uno nuevo." };
    if (result.reason === "pending-exists") {
      return { error: "Ya avisaste de un pago. En cuanto lo revisen podrás avisar de otro." };
    }
    return { error: "No tienes pagos pendientes." };
  }

  await recordAudit({
    orgId: result.report.orgId,
    actorType: "tenant",
    actorId: result.report.tenantId,
    action: "payment.reported",
    entityType: "tenant",
    entityId: result.report.tenantId,
    next: { amountCentavos, paidOn: d.paidOn },
  });

  revalidatePath("/portal/" + token);
  revalidatePath("/dashboard");
  return { ok: true };
}
