import { notFound } from "next/navigation";
import Link from "next/link";
import { IconDownload } from "@/app/_components/icons";
import Image from "next/image";
import { requireApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import PrintButton from "./_components/print-button";
import {
  dueDateFor,
  wasOnTime,
  formatMXN,
  formatPhone,
  formatES,
  formatInAppTZ,
  parseISO,
} from "@/lib/dates";

type Props = {
  params: Promise<{ id: string; year: string; month: string }>;
};

const MONTH_NAMES_ES = [
  "Enero","Febrero","Marzo","Abril","Mayo","Junio",
  "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre",
];

const METHOD_LABELS: Record<string, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia bancaria",
  deposito: "Depósito bancario",
  otro: "Otro",
};

export default async function ReciboPage({ params }: Props) {
  const { id, year: yearStr, month: monthStr } = await params;
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);

  if (isNaN(year) || isNaN(month) || month < 1 || month > 12) notFound();

  const session = await requireApprovedSession();
  const { user } = session;
  const scoped = dalFor(session);

  const [tenant, payment] = await Promise.all([
    scoped.tenants.get(id),
    scoped.payments.get(id, year, month),
  ]);

  if (!tenant) notFound();
  if (!payment?.paidAt) notFound();

  const receiptNumber = await scoped.payments.getOrAssignReceiptNumber(id, year, month);

  const dueDate = dueDateFor(tenant.rentSince, year, month);
  const paidOnTime = wasOnTime(dueDate, new Date(payment.paidAt));
  const lateFee = Number(payment.lateFeeAmountCentavos ?? 0);
  const total = payment.paidAmountCentavos ?? tenant.rentAmountCentavos + lateFee;
  const monthLabel = MONTH_NAMES_ES[month - 1];

  return (
    <>
      {/* Print/back controls — hidden when printing */}
      <div className="print:hidden mb-6 flex items-center gap-3">
        <Link
          href={`/tenants/${id}/payments/${year}/${month}`}
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          ← Volver
        </Link>
        <PrintButton />
        <a
          href={`/tenants/${id}/payments/${year}/${month}/recibo/pdf`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-card-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted transition-colors"
        >
          <IconDownload className="h-4 w-4" />
          Descargar PDF
        </a>
      </div>

      {/* Receipt */}
      <div
        id="recibo"
        data-theme="light"
        className="max-w-md mx-auto bg-white text-slate-900 border border-card-border rounded-2xl p-8 space-y-6 print:border-0 print:rounded-none print:shadow-none print:max-w-none print:p-6"
      >
        {/* Header */}
        <div className="text-center space-y-1 border-b border-slate-200 pb-6">
          <div className="flex justify-center">
            <Image src="/logo-light.png" alt="RentMind" width={462} height={480} className="h-8 w-auto" />
          </div>
          <h1 className="text-xl font-bold">Recibo de Pago</h1>
          <p className="text-sm text-slate-500">
            {monthLabel} {year}
          </p>
          {receiptNumber && (
            <p className="text-xs text-slate-400">{receiptNumber}</p>
          )}
        </div>

        {/* Parties */}
        <div className="grid grid-cols-2 gap-6">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Inquilino
            </p>
            <p className="font-semibold">{tenant.name}</p>
            <p className="text-sm text-slate-600">{tenant.address}</p>
            {tenant.phone && (
              <p className="text-sm text-slate-600">{formatPhone(tenant.phone)}</p>
            )}
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Propietario
            </p>
            <p className="font-semibold">{user.name}</p>
            <p className="text-sm text-slate-600">{user.email}</p>
          </div>
        </div>

        {/* Details */}
        <div className="border-t border-slate-200 pt-6 space-y-3">
          <Row label="Período" value={`${monthLabel} ${year}`} />
          <Row
            label="Fecha de vencimiento"
            value={formatES(parseISO(dueDate), "d 'de' MMMM yyyy")}
          />
          <Row
            label="Fecha de pago"
            value={formatInAppTZ(new Date(payment.paidAt!), "d 'de' MMMM yyyy, HH:mm")}
          />
          <Row
            label="Estado"
            value={paidOnTime ? "Pagado a tiempo" : "Pagado con retraso"}
          />
          {payment.paymentMethod && (
            <Row
              label="Método de pago"
              value={METHOD_LABELS[payment.paymentMethod] ?? payment.paymentMethod}
            />
          )}
          {payment.paymentReference && (
            <Row label="Referencia" value={payment.paymentReference} />
          )}
        </div>

        {/* Amounts */}
        <div className="border-t border-slate-200 pt-4 space-y-2">
          <Row label="Renta" value={formatMXN(payment.expectedAmountCentavos)} />
          {lateFee > 0 && (
            <Row
              label={`Recargo por mora (${payment.lateFeePercent}%)`}
              value={`+${formatMXN(lateFee)}`}
            />
          )}
          <div className="border-t border-slate-200 pt-2 flex justify-between">
            <span className="font-bold">Total cobrado</span>
            <span className="font-bold text-lg">{formatMXN(total)}</span>
          </div>
        </div>

        {payment.note && (
          <div className="border-t border-slate-200 pt-4 space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Notas</p>
            <p className="text-sm text-slate-700">{payment.note}</p>
          </div>
        )}

        {/* Footer */}
        <div className="border-t border-slate-200 pt-4 text-center text-xs text-slate-400 space-y-1">
          <p>Este recibo fue generado automáticamente por RentMind.</p>
          <p>
            Emitido el{" "}
            {formatInAppTZ(new Date(), "d 'de' MMMM yyyy")}
          </p>
        </div>
      </div>

      <style>{`
        @media print {
          body > * { visibility: hidden; }
          #recibo, #recibo * { visibility: visible; }
          #recibo { position: absolute; top: 0; left: 0; width: 100%; }
        }
      `}</style>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-slate-900">{value}</span>
    </div>
  );
}
