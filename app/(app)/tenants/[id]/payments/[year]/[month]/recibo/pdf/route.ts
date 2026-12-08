import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { getApprovedSession } from "@/lib/session";
import { dal, dalFor, getReceiptDataForPortalToken } from "@/lib/dal";
import { ReceiptDocument } from "@/lib/receipt-pdf";
import { dueDateFor, wasOnTime } from "@/lib/dates";
import type { Tenant, RentPayment } from "@/lib/db";

type Params = {
  params: Promise<{ id: string; year: string; month: string }>;
};

const MONTH_NAMES_ES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export async function GET(req: NextRequest, { params }: Params) {
  const { id, year: yearStr, month: monthStr } = await params;
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  if (isNaN(year) || isNaN(month) || month < 1 || month > 12) {
    return new NextResponse("Not found", { status: 404 });
  }

  const session = await getApprovedSession();

  let tenant: Tenant;
  let payment: RentPayment;
  let ownerId: string;
  let ownerName: string;
  let ownerEmail: string;
  let receiptNumber: string | null;

  if (session) {
    const scoped = dalFor(session);
    const [t, p] = await Promise.all([scoped.tenants.get(id), scoped.payments.get(id, year, month)]);
    if (!t || !p?.paidAt) return new NextResponse("Not found", { status: 404 });
    tenant = t;
    payment = p;
    ownerId = session.orgId;
    ownerName = session.org.name;
    ownerEmail = session.user.email;
    receiptNumber = await scoped.payments.getOrAssignReceiptNumber(id, year, month);
  } else {
    const token = req.nextUrl.searchParams.get("token");
    if (!token) return new NextResponse("Not found", { status: 404 });
    const data = await getReceiptDataForPortalToken(token, id, year, month);
    if (!data || !data.payment.paidAt) return new NextResponse("Not found", { status: 404 });
    tenant = data.tenant;
    payment = data.payment;
    ownerId = tenant.orgId;
    ownerName = data.ownerName;
    ownerEmail = data.ownerEmail;
    receiptNumber = await dal(ownerId).payments.getOrAssignReceiptNumber(id, year, month);
  }

  if (!receiptNumber || !payment.paidAt) {
    return new NextResponse("Not found", { status: 404 });
  }
  const paidAt = payment.paidAt;

  const dueDate = dueDateFor(tenant.rentSince, year, month);
  const lateFee = Number(payment.lateFeeAmountCentavos ?? 0);
  const total = payment.paidAmountCentavos ?? tenant.rentAmountCentavos + lateFee;

  const buffer = await renderToBuffer(
    ReceiptDocument({
      receiptNumber,
      issuedAt: new Date(),
      tenantName: tenant.name,
      tenantAddress: tenant.address ?? "",
      tenantPhone: tenant.phone,
      ownerName,
      ownerEmail,
      monthLabel: MONTH_NAMES_ES[month - 1],
      year,
      dueDate,
      paidAt: new Date(paidAt),
      paidOnTime: wasOnTime(dueDate, new Date(paidAt)),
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
      "Content-Disposition": `inline; filename="${receiptNumber}.pdf"`,
      // Personal financial data behind a session or a bearer token: never
      // stored by a browser or a proxy, so signing out (or revoking the
      // portal link) leaves no copy that can be re-opened from cache.
      "Cache-Control": "private, no-store",
    },
  });
}
