import { NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { requireSession } from "@/lib/session";
import { dal } from "@/lib/dal";
import { ReceiptDocument } from "@/lib/receipt-pdf";
import { dueDateFor, wasOnTime } from "@/lib/dates";

type Params = {
  params: Promise<{ id: string; year: string; month: string }>;
};

const MONTH_NAMES_ES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export async function GET(_req: Request, { params }: Params) {
  const { id, year: yearStr, month: monthStr } = await params;
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  if (isNaN(year) || isNaN(month) || month < 1 || month > 12) {
    return new NextResponse("Not found", { status: 404 });
  }

  const { user } = await requireSession();
  const scoped = dal(user.id);

  const [tenant, payment] = await Promise.all([
    scoped.tenants.get(id),
    scoped.payments.get(id, year, month),
  ]);
  if (!tenant || !payment?.paidAt) {
    return new NextResponse("Not found", { status: 404 });
  }

  const receiptNumber = await scoped.payments.getOrAssignReceiptNumber(id, year, month);
  if (!receiptNumber) {
    return new NextResponse("Not found", { status: 404 });
  }

  const dueDate = dueDateFor(tenant.rentSince, year, month);
  const lateFee = Number(payment.lateFeeAmountCentavos ?? 0);
  const total = payment.paidAmountCentavos ?? tenant.rentAmountCentavos + lateFee;

  const buffer = await renderToBuffer(
    ReceiptDocument({
      receiptNumber,
      issuedAt: new Date(),
      tenantName: tenant.name,
      tenantAddress: tenant.address,
      tenantPhone: tenant.phone,
      ownerName: user.name,
      ownerEmail: user.email,
      monthLabel: MONTH_NAMES_ES[month - 1],
      year,
      dueDate,
      paidAt: new Date(payment.paidAt),
      paidOnTime: wasOnTime(dueDate, new Date(payment.paidAt)),
      paymentMethod: payment.paymentMethod,
      paymentReference: payment.paymentReference,
      expectedAmountCentavos: payment.expectedAmountCentavos,
      lateFeeAmountCentavos: lateFee,
      lateFeePercent: String(payment.lateFeePercent ?? "0"),
      totalCentavos: total,
      note: payment.note,
    })
  );

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${receiptNumber}.pdf"`,
    },
  });
}
