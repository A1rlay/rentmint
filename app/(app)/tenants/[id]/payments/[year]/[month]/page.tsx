import { notFound } from "next/navigation";
import Link from "next/link";
import { IconPrinter } from "@/app/_components/icons";
import { requireApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import AcknowledgmentReview from "./_components/acknowledgment-review";
import {
  dueDateFor,
  computeLateFee,
  wasOnTime,
  isLateFeeDue,
  formatMXN,
  parseISO,
  formatES,
  formatInAppTZ,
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

export default async function PaymentDetailPage({ params }: Props) {
  const { id, year: yearStr, month: monthStr } = await params;
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);

  if (isNaN(year) || isNaN(month) || month < 1 || month > 12) notFound();

  const session = await requireApprovedSession();
  const scoped = dalFor(session);

  const [tenant, payment] = await Promise.all([
    scoped.tenants.get(id),
    scoped.payments.get(id, year, month),
  ]);

  if (!tenant) notFound();

  const dueDate = dueDateFor(tenant.rentSince, year, month);
  const isLate = isLateFeeDue(dueDate, tenant.lateFeeGraceDays ?? 0);
  const computedLateFee = computeLateFee(
    tenant.rentAmountCentavos,
    tenant.lateFeePercent ?? "0"
  );

  const isPaid = !!payment?.paidAt;
  const paidOnTime = isPaid
    ? wasOnTime(dueDate, new Date(payment!.paidAt!))
    : null;

  return (
    <div className="max-w-lg mx-auto space-y-6">
      {/* A real control rather than bare text with an arrow glued to it:
          the previous version had no hit area, no hover surface, and the
          name ran straight into the arrow. */}
      <Link
        href={`/tenants/${id}`}
        className="inline-flex items-center gap-1.5 self-start rounded-lg border border-card-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
      >
        <span aria-hidden="true">←</span>
        <span className="truncate max-w-[16rem]">{tenant.name}</span>
      </Link>

      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            {MONTH_NAMES_ES[month - 1]} {year}
          </h1>
          <p className="text-sm text-muted-foreground">Detalle de pago</p>
        </div>
        {isPaid && (
          <Link
            href={`/tenants/${id}/payments/${year}/${month}/recibo`}
            className="inline-flex items-center gap-1.5 text-sm border border-card-border rounded-lg px-3 py-2 text-foreground hover:bg-muted transition-colors flex-shrink-0"
          >
            <IconPrinter className="h-4 w-4" />
            Recibo
          </Link>
        )}
      </div>

      <div className="app-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Estado</span>
          {isPaid ? (
            <span
              className={`text-xs font-semibold px-3 py-1 rounded-full border ${
                paidOnTime ? "badge-paid" : "badge-late"
              }`}
            >
              {paidOnTime ? "Pagado a tiempo" : "Pagado con retraso"}
            </span>
          ) : isLate ? (
            <span className="text-xs font-semibold px-3 py-1 rounded-full border badge-overdue">
              Vencido
            </span>
          ) : (
            <span className="text-xs font-semibold px-3 py-1 rounded-full border badge-pending">
              Pendiente
            </span>
          )}
        </div>

        <hr className="border-card-border" />

        <Row label="Fecha de vencimiento" value={formatES(parseISO(dueDate), "d 'de' MMMM yyyy")} />
        <Row label="Renta esperada" value={formatMXN(payment?.expectedAmountCentavos ?? tenant.rentAmountCentavos)} />

        {(isLate || (payment && Number(payment.lateFeeAmountCentavos) > 0)) && (
          <Row
            label={`Recargo por mora (${payment?.lateFeePercent ?? tenant.lateFeePercent}%)`}
            value={formatMXN(payment?.lateFeeAmountCentavos ?? computedLateFee)}
            highlight
          />
        )}

        {isPaid && (
          <>
            <hr className="border-card-border" />
            <Row label="Monto cobrado" value={formatMXN(payment!.paidAmountCentavos ?? 0)} strong />
            <Row
              label="Fecha de pago"
              value={formatInAppTZ(new Date(payment!.paidAt!), "d 'de' MMMM yyyy, HH:mm")}
            />
            {payment?.paymentMethod && (
              <Row
                label="Método de pago"
                value={METHOD_LABELS[payment.paymentMethod] ?? payment.paymentMethod}
              />
            )}
            {payment?.paymentReference && (
              <Row label="Referencia" value={payment.paymentReference} />
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">Confirmación desde su portal</span>
              {!payment?.acknowledgedAt ? (
                <span className="text-sm text-foreground">Sin confirmar</span>
              ) : payment.acknowledgmentVerifiedAt ? (
                <span className="text-sm text-foreground text-right">
                  ✓ Verificado — {payment.acknowledgedByName} ·{" "}
                  {formatInAppTZ(new Date(payment.acknowledgedAt), "d MMM yyyy")}
                </span>
              ) : (
                <div className="flex flex-col items-end gap-1.5">
                  <span className="text-xs px-2 py-0.5 rounded-full border badge-warning">
                    Pendiente de verificación — {payment.acknowledgedByName}
                  </span>
                  <AcknowledgmentReview tenantId={id} year={year} month={month} />
                </div>
              )}
            </div>
            {payment?.acknowledgmentComment && (
              <p className="text-sm text-muted-foreground text-right">
                “{payment.acknowledgmentComment}”
              </p>
            )}
          </>
        )}

        {!isPaid && isLate && (
          <>
            <hr className="border-card-border" />
            <Row
              label="Total a cobrar"
              value={formatMXN(tenant.rentAmountCentavos + computedLateFee)}
              strong
            />
          </>
        )}

        {payment?.note && (
          <>
            <hr className="border-card-border" />
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Notas</p>
              <p className="text-sm text-foreground">{payment.note}</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  highlight,
  strong,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  strong?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className={`text-sm ${highlight ? "text-destructive" : "text-muted-foreground"}`}>
        {label}
      </span>
      <span className={`text-sm ${strong ? "font-bold text-foreground" : "text-foreground"}`}>
        {value}
      </span>
    </div>
  );
}
