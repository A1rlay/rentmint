import { NextResponse } from "next/server";
import { getApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import { formatInAppTZ } from "@/lib/dates";
import { toCsv } from "@/lib/csv";

type Params = { params: Promise<{ id: string }> };

const HEADERS = [
  "Año", "Mes", "Fecha de vencimiento", "Renta esperada (MXN)", "Monto pagado (MXN)",
  "Fecha de pago", "Recargo por mora (MXN)", "Método de pago", "Referencia",
  "Número de recibo", "Confirmado por inquilino", "Nota",
];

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
      p.paidAt ? formatInAppTZ(new Date(p.paidAt), "yyyy-MM-dd HH:mm") : "",
      p.lateFeeAmountCentavos ? (p.lateFeeAmountCentavos / 100).toFixed(2) : "",
      p.paymentMethod ?? "",
      p.paymentReference ?? "",
      p.receiptNumber ?? "",
      p.acknowledgedAt ? `${p.acknowledgedByName} (${formatInAppTZ(new Date(p.acknowledgedAt), "yyyy-MM-dd")})` : "",
      p.note ?? "",
    ]);

  // `toCsv` neutralises spreadsheet formulas as well as quoting: the
  // "Confirmado por" name is typed by an unauthenticated portal visitor.
  const csv = toCsv([HEADERS, ...rows]);
  const bom = "﻿"; // Excel-friendly UTF-8 BOM

  return new NextResponse(bom + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pagos-${tenant.name.replace(/[^\w.-]+/g, "_")}.csv"`,
      // Personal financial data behind a session or a bearer token: never
      // stored by a browser or a proxy, so signing out (or revoking the
      // portal link) leaves no copy that can be re-opened from cache.
      "Cache-Control": "private, no-store",
    },
  });
}
