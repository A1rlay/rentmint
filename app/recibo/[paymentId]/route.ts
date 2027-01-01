import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { getApprovedSession } from "@/lib/session";
import { dal, dalFor, getReceiptForPortal } from "@/lib/dal";
import { ReceiptDocument, receiptProps } from "@/lib/receipt-pdf";
import type { RentPayment, Tenant } from "@/lib/db";

type Params = {
  params: Promise<{ paymentId: string }>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Found = {
  tenant: Tenant;
  payment: RentPayment;
  ownerName: string;
  ownerEmail: string | null;
  businessType: string;
};

export async function GET(req: NextRequest, { params }: Params) {
  const { paymentId } = await params;
  if (!UUID.test(paymentId)) return new NextResponse("Not found", { status: 404 });

  let found: Found | null = null;

  const session = await getApprovedSession();
  if (session) {
    const scoped = dalFor(session);
    const payment = await scoped.payments.getById(paymentId);
    if (payment) {
      const tenant = await scoped.tenants.get(payment.tenantId);
      if (!tenant) return new NextResponse("Not found", { status: 404 });
      found = {
        tenant,
        payment,
        ownerName: session.org.name,
        ownerEmail: session.user.email,
        businessType: session.org.businessType,
      };
    }
  }

  if (!found) {
    const token = req.nextUrl.searchParams.get("token");
    if (!token) return new NextResponse("Not found", { status: 404 });
    const data = await getReceiptForPortal(token, paymentId);
    if (!data) return new NextResponse("Not found", { status: 404 });
    found = {
      tenant: data.tenant,
      payment: data.payment,
      ownerName: data.ownerName,
      ownerEmail: null,
      businessType: data.businessType,
    };
  }

  if (found.payment.paidAt === null) return new NextResponse("Not found", { status: 404 });

  const receiptNumber = await dal(found.tenant.orgId).payments.receiptNumberFor(paymentId);
  if (!receiptNumber) return new NextResponse("Not found", { status: 404 });

  const buffer = await renderToBuffer(
    ReceiptDocument(
      receiptProps({
        tenant: found.tenant,
        payment: found.payment,
        receiptNumber,
        ownerName: found.ownerName,
        ownerEmail: found.ownerEmail,
        businessType: found.businessType,
      })
    )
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
