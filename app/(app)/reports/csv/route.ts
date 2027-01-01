import { NextResponse } from "next/server";
import { getApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import { formatInAppTZ, todayMX } from "@/lib/dates";
import { obligationName } from "@/lib/ledger";
import { toCsv } from "@/lib/csv";

const HEADERS = [
  "Nombre", "Referencia", "Concepto", "Vence", "Monto", "Recargo", "Pagado",
  "Fecha de pago", "Método", "Referencia de pago", "Recibo", "Nota",
];

function methodLabel(method: string | null): string {
  if (method === "opening") return "Antes de RentMind";
  return method ?? "";
}

export async function GET() {
  // A route handler must refuse, not redirect: redirect() here serves a
  // 307 that a fetch() reads as success.
  const session = await getApprovedSession();
  if (!session) return new NextResponse("Forbidden", { status: 403 });
  const scoped = dalFor(session);

  const items = await scoped.payments.exportRows();

  const rows = items.map(({ tenant, payment: p }) => [
    tenant.name,
    tenant.address ?? "",
    obligationName(p, tenant.paymentCount),
    p.dueDate,
    (p.expectedAmountCentavos / 100).toFixed(2),
    p.lateFeeAmountCentavos ? (p.lateFeeAmountCentavos / 100).toFixed(2) : "",
    p.paidAmountCentavos != null ? (p.paidAmountCentavos / 100).toFixed(2) : "",
    p.paidAt ? formatInAppTZ(p.paidAt, "yyyy-MM-dd HH:mm") : "",
    methodLabel(p.paymentMethod),
    p.paymentReference ?? "",
    p.receiptNumber ?? "",
    p.note ?? "",
  ]);

  // `toCsv` neutralises spreadsheet formulas as well as quoting: the
  // customer and note fields are typed by people outside the business.
  const csv = toCsv([HEADERS, ...rows]);
  const bom = "﻿"; // Excel-friendly UTF-8 BOM

  return new NextResponse(bom + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pagos-${todayMX()}.csv"`,
      // Personal financial data behind a session: never stored by a browser
      // or a proxy, so signing out leaves no copy that can be re-opened from cache.
      "Cache-Control": "private, no-store",
    },
  });
}
