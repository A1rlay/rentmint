import { NextResponse } from "next/server";
import { getApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import { format } from "@/lib/dates";

type Params = { params: Promise<{ id: string }> };

const HEADERS = [
  "Año", "Mes", "Fecha de vencimiento", "Renta esperada (MXN)", "Monto pagado (MXN)",
  "Fecha de pago", "Recargo por mora (MXN)", "Método de pago", "Referencia",
  "Número de recibo", "Confirmado por inquilino", "Nota",
];

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  // A route handler must refuse, not redirect: redirect() here serves a
  // 307 that a fetch() reads as success.
  const session = await getApprovedSession();
  if (!session) return new NextResponse("Forbidden", { status: 403 });
  const scoped = dalFor(session);

  const [tenant, payments] = await Promise.all([
    scoped.tenants.get(id),
    scoped.payments.forTenant(id),
  ]);
  if (!tenant) return new NextResponse("Not found", { status: 404 });

  const rows = payments
    .slice()
    .sort((a, b) => a.periodYear - b.periodYear || a.periodMonth - b.periodMonth)
    .map((p) => [
      String(p.periodYear),
      String(p.periodMonth),
      p.dueDate,
      (p.expectedAmountCentavos / 100).toFixed(2),
      p.paidAmountCentavos != null ? (p.paidAmountCentavos / 100).toFixed(2) : "",
      p.paidAt ? format(new Date(p.paidAt), "yyyy-MM-dd HH:mm") : "",
      p.lateFeeAmountCentavos ? (p.lateFeeAmountCentavos / 100).toFixed(2) : "",
      p.paymentMethod ?? "",
      p.paymentReference ?? "",
      p.receiptNumber ?? "",
      p.acknowledgedAt ? `${p.acknowledgedByName} (${format(new Date(p.acknowledgedAt), "yyyy-MM-dd")})` : "",
      p.note ?? "",
    ]);

  const csv = [HEADERS, ...rows].map((r) => r.map(csvEscape).join(",")).join("\r\n");
  const bom = "﻿"; // Excel-friendly UTF-8 BOM

  return new NextResponse(bom + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pagos-${tenant.name.replace(/[^\w.-]+/g, "_")}.csv"`,
    },
  });
}
