import { NextResponse } from "next/server";
import JSZip from "jszip";
import { renderToBuffer } from "@react-pdf/renderer";
import { getApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import { ReceiptDocument } from "@/lib/receipt-pdf";
import { describeAuditEntry } from "@/lib/timeline";
import { dueDateFor, wasOnTime, formatMXN, formatES, formatInAppTZ, formatPhone, format } from "@/lib/dates";

type Params = { params: Promise<{ id: string }> };

const MONTH_NAMES_ES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const CATEGORY_LABELS: Record<string, string> = {
  lease: "Contrato firmado",
  amendment: "Enmienda",
  inventory: "Inventario",
  move_in_inspection: "Inspección de entrada",
  move_out_inspection: "Inspección de salida",
};

const LEASE_STATUS_LABELS: Record<string, string> = {
  active: "Vigente",
  expired: "Vencido",
  terminated: "Terminado",
  renewed: "Renovado",
};

function safeName(name: string): string {
  return name.replace(/[^\w.-]+/g, "_").slice(0, 120) || "archivo";
}

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  // A route handler must refuse, not redirect: redirect() here serves a
  // 307 that a fetch() reads as success.
  const session = await getApprovedSession();
  if (!session) return new NextResponse("Forbidden", { status: 403 });
  const scoped = dalFor(session);

  const [tenant, payments, bills, leases, documents, communications, timeline] =
    await Promise.all([
      scoped.tenants.get(id),
      scoped.payments.forTenant(id),
      scoped.bills.forTenant(id),
      scoped.leases.forTenant(id),
      // The ZIP writes the real files, so this is the one caller that
      // legitimately needs the bytea column.
      scoped.documents.forTenantWithContent(id),
      scoped.communications.forTenant(id),
      scoped.timeline(id),
    ]);
  if (!tenant) return new NextResponse("Not found", { status: 404 });

  const zip = new JSZip();

  // ── Summary ──────────────────────────────────────────────────────────
  const totalExpected = payments.reduce((s, p) => s + p.expectedAmountCentavos, 0);
  const totalPaid = payments.reduce((s, p) => s + (p.paidAmountCentavos ?? 0), 0);
  const outstanding = payments
    .filter((p) => !p.paidAt)
    .reduce((s, p) => s + p.expectedAmountCentavos, 0);

  const summaryLines = [
    `Expediente de inquilino — ${tenant.name}`,
    `Generado el ${formatInAppTZ(new Date(), "d 'de' MMMM yyyy, HH:mm")}`,
    "",
    tenant.address ? `Dirección: ${tenant.address}` : null,
    tenant.phone ? `Teléfono: ${formatPhone(tenant.phone)}` : null,
    `Propietario: ${session.org.name} (${session.user.email})`,
    `Inquilino desde: ${formatES(new Date(tenant.rentSince), "d MMM yyyy")}`,
    `Renta mensual: ${formatMXN(tenant.rentAmountCentavos)}`,
    "",
    "── Resumen de pagos ──",
    `Total esperado: ${formatMXN(totalExpected)}`,
    `Total pagado: ${formatMXN(totalPaid)}`,
    `Saldo pendiente: ${formatMXN(outstanding)}`,
    `Períodos registrados: ${payments.length}`,
  ].filter((l): l is string => l !== null);
  zip.file("resumen.txt", summaryLines.join("\n"));

  // ── Timeline ─────────────────────────────────────────────────────────
  const timelineLines = timeline.map((e) => {
    const d = describeAuditEntry(e);
    return `${format(d.createdAt, "yyyy-MM-dd HH:mm")}  [${d.actor}]  ${d.label}`;
  });
  zip.file("cronologia.txt", timelineLines.join("\n") || "Sin actividad registrada.");

  // ── Lease ────────────────────────────────────────────────────────────
  const leaseFolder = zip.folder("contrato")!;
  if (leases.length > 0) {
    const leaseLines = leases.map(
      (l) =>
        `${formatES(new Date(l.startDate), "d MMM yyyy")} – ${l.endDate ? formatES(new Date(l.endDate), "d MMM yyyy") : "Indefinido"} · ` +
        `${formatMXN(l.monthlyRentCentavos)}/mes · Depósito: ${l.depositCentavos != null ? formatMXN(l.depositCentavos) : "—"} · ` +
        `${LEASE_STATUS_LABELS[l.status] ?? l.status}${l.notes ? ` · ${l.notes}` : ""}`
    );
    leaseFolder.file("contratos.txt", leaseLines.join("\n"));
  }
  for (const doc of documents.filter((d) => d.relatedType === "lease")) {
    const label = CATEGORY_LABELS[doc.category] ?? doc.category;
    leaseFolder.file(`${safeName(label)}-${doc.id.slice(0, 8)}-${safeName(doc.filename)}`, doc.content);
  }

  // ── Rent receipts (real PDFs for every paid period) ─────────────────
  // Generated concurrently rather than one-at-a-time-awaited: each period
  // is an independent DB round trip (getOrAssignReceiptNumber) plus a PDF
  // render, and a tenant with years of history could otherwise serialize
  // dozens of sequential round trips into one slow export. The counter
  // increment inside getOrAssignReceiptNumber is already safe under
  // concurrent callers (onConflictDoUpdate + re-read fallback — see
  // lib/dal.ts), so parallelizing here doesn't introduce a race. Promise.all
  // preserves input order in its results regardless of resolution timing,
  // so the zip's file order is unaffected.
  const receiptsFolder = zip.folder("recibos-pago")!;
  const receipts = await Promise.all(
    payments
      .filter((p) => p.paidAt)
      .map(async (payment) => {
        const receiptNumber = await scoped.payments.getOrAssignReceiptNumber(
          id,
          payment.periodYear,
          payment.periodMonth
        );
        if (!receiptNumber) return null;

        const dueDate = dueDateFor(tenant.rentSince, payment.periodYear, payment.periodMonth);
        const lateFee = Number(payment.lateFeeAmountCentavos ?? 0);
        const total = payment.paidAmountCentavos ?? tenant.rentAmountCentavos + lateFee;

        const buffer = await renderToBuffer(
          ReceiptDocument({
            receiptNumber,
            issuedAt: new Date(),
            tenantName: tenant.name,
            tenantAddress: tenant.address ?? "",
            tenantPhone: tenant.phone,
            ownerName: session.org.name,
            ownerEmail: session.user.email,
            monthLabel: MONTH_NAMES_ES[payment.periodMonth - 1],
            year: payment.periodYear,
            dueDate,
            paidAt: new Date(payment.paidAt!),
            paidOnTime: wasOnTime(dueDate, new Date(payment.paidAt!)),
            paymentMethod: payment.paymentMethod,
            paymentReference: payment.paymentReference,
            expectedAmountCentavos: payment.expectedAmountCentavos,
            lateFeeAmountCentavos: lateFee,
            lateFeePercent: String(payment.lateFeePercent ?? "0"),
            totalCentavos: total,
            note: payment.note,
          })
        );
        return { receiptNumber, buffer };
      })
  );
  for (const receipt of receipts) {
    if (receipt) receiptsFolder.file(`${receipt.receiptNumber}.pdf`, receipt.buffer);
  }

  // ── Utility bills ────────────────────────────────────────────────────
  const billsFolder = zip.folder("recibos-servicios")!;
  if (bills.length > 0) {
    const billLines = bills.map(
      (b) =>
        `${b.periodYear && b.periodMonth ? `${MONTH_NAMES_ES[b.periodMonth - 1]} ${b.periodYear} · ` : ""}` +
        `${b.amountCentavos != null ? formatMXN(b.amountCentavos) : "—"} · ${b.paid ? "Pagado" : "Pendiente"}${b.note ? ` · ${b.note}` : ""}`
    );
    billsFolder.file("recibos.txt", billLines.join("\n"));
  }
  for (const doc of documents.filter((d) => d.relatedType === "bill")) {
    billsFolder.file(`${doc.id.slice(0, 8)}-${safeName(doc.filename)}`, doc.content);
  }

  // ── Communications ───────────────────────────────────────────────────
  const commsFolder = zip.folder("comunicaciones")!;
  if (communications.length > 0) {
    const commLines = communications.map(
      (c) => `${formatES(new Date(c.occurredAt), "d MMM yyyy")} · ${c.type} · ${c.summary}`
    );
    commsFolder.file("comunicaciones.txt", commLines.join("\n"));
  }
  for (const doc of documents.filter((d) => d.relatedType === "communicationLog")) {
    commsFolder.file(`${doc.id.slice(0, 8)}-${safeName(doc.filename)}`, doc.content);
  }

  // ── Tenant photo ─────────────────────────────────────────────────────
  const photoDoc = documents.find((d) => d.id === tenant.photoDocumentId);
  if (photoDoc) {
    zip.file(`foto-${safeName(photoDoc.filename)}`, photoDoc.content);
  }

  const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });
  return new NextResponse(new Uint8Array(zipBuffer), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="expediente-${safeName(tenant.name)}.zip"`,
      // Personal financial data behind a session or a bearer token: never
      // stored by a browser or a proxy, so signing out (or revoking the
      // portal link) leaves no copy that can be re-opened from cache.
      "Cache-Control": "private, no-store",
    },
  });
}
