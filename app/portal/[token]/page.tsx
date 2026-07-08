import { notFound } from "next/navigation";
import Image from "next/image";
import { getPortalByToken } from "@/lib/dal";
import {
  allPeriodsFrom,
  dueDateFor,
  collectionColor,
  wasOnTime,
  computeLateFee,
  isLateFeeDue,
  formatMXN,
  formatES,
  parseISO,
  todayMX,
} from "@/lib/dates";
import type { RentPayment } from "@/lib/db";

type Props = { params: Promise<{ token: string }> };

const MONTH_NAMES_ES = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
];

const MONTH_NAMES_FULL = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export default async function PortalPage({ params }: Props) {
  const { token } = await params;
  const data = await getPortalByToken(token);
  if (!data) notFound();

  const { tenant, payments, bills } = data;

  const paymentMap = new Map<string, RentPayment>();
  for (const p of payments) {
    paymentMap.set(`${p.periodYear}-${p.periodMonth}`, p);
  }

  const periods = allPeriodsFrom(tenant.rentSince);
  const today = todayMX();

  // Find next unpaid period for the status card
  let nextDueDate: string | null = null;
  for (const { year, month } of periods) {
    const key = `${year}-${month}`;
    if (!paymentMap.get(key)?.paidAt) {
      nextDueDate = dueDateFor(tenant.rentSince, year, month);
      break;
    }
  }

  const color = nextDueDate ? collectionColor(nextDueDate) : "green";
  const portalCards = {
    green: { bg: "portal-card-green", text: "portal-text-green", badge: "badge-paid" },
    yellow: { bg: "portal-card-yellow", text: "portal-text-yellow", badge: "badge-warning" },
    red: { bg: "portal-card-red", text: "portal-text-red", badge: "badge-overdue" },
  };
  const c = portalCards[color];

  // Group bills by type
  const billsByType = new Map<string, typeof bills>();
  for (const b of bills) {
    if (!billsByType.has(b.typeName)) billsByType.set(b.typeName, []);
    billsByType.get(b.typeName)!.push(b);
  }

  // Group periods by year for calendar
  const byYear = new Map<number, { year: number; month: number }[]>();
  for (const p of [...periods].reverse()) {
    if (!byYear.has(p.year)) byYear.set(p.year, []);
    byYear.get(p.year)!.push(p);
  }

  return (
    <div className="min-h-screen bg-muted">
      {/* Header */}
      <div className="bg-card border-b border-card-border px-6 py-4 flex items-center justify-between">
        <span className="font-bold text-foreground">RentMind</span>
        <span className="text-sm text-muted-foreground">Portal del inquilino</span>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        {/* Tenant identity */}
        <div className="bg-card border border-card-border rounded-xl p-6 flex items-center gap-4">
          <div className="relative w-16 h-16 rounded-full overflow-hidden bg-muted border border-card-border flex-shrink-0">
            {tenant.photoUrl ? (
              <Image src={tenant.photoUrl} alt={tenant.name} fill className="object-cover" sizes="64px" />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-2xl font-bold text-muted-foreground">
                {tenant.name.charAt(0).toUpperCase()}
              </div>
            )}
          </div>
          <div>
            <p className="text-lg font-bold text-foreground">{tenant.name}</p>
            <p className="text-sm text-muted-foreground">{tenant.address}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Propietario: {tenant.ownerName}
            </p>
          </div>
        </div>

        {/* Rent status card */}
        <div className={`rounded-xl border p-5 ${c.bg}`}>
          <div className="flex items-center justify-between">
            <div>
              <p className={`text-xs font-semibold uppercase tracking-wide ${c.text}`}>
                {color === "red" ? "Pago vencido" : color === "yellow" ? "Próximo pago" : "Próximo pago"}
              </p>
              <p className="text-2xl font-bold text-foreground mt-1">
                {formatMXN(tenant.rentAmountCentavos)}
              </p>
              {nextDueDate && (
                <p className={`text-sm mt-0.5 ${c.text}`}>
                  Vence el {formatES(parseISO(nextDueDate), "d 'de' MMMM yyyy")}
                </p>
              )}
              {!nextDueDate && (
                <p className="text-sm portal-text-green mt-0.5">¡Todo al corriente!</p>
              )}
            </div>
            <div className={`text-3xl px-4 py-2 rounded-xl border font-bold ${c.badge}`}>
              {color === "red" ? "!" : color === "yellow" ? "~" : "✓"}
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-black/5 flex gap-6 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Renta mensual</p>
              <p className="font-semibold">{formatMXN(tenant.rentAmountCentavos)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Inquilino desde</p>
              <p className="font-semibold">{formatES(parseISO(tenant.rentSince), "d MMM yyyy")}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Día de pago</p>
              <p className="font-semibold">Día {parseISO(tenant.rentSince).getDate()}</p>
            </div>
          </div>
        </div>

        {/* Payment calendar */}
        <div className="bg-card border border-card-border rounded-xl p-5 space-y-4">
          <h2 className="font-semibold text-foreground">Historial de pagos</h2>
          {Array.from(byYear.entries()).map(([year, yearPeriods]) => (
            <div key={year} className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">{year}</p>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                {yearPeriods.map(({ year: y, month: m }) => {
                  const key = `${y}-${m}`;
                  const payment = paymentMap.get(key);
                  const dueDate = dueDateFor(tenant.rentSince, y, m);
                  const isLate = payment?.paidAt
                    ? !wasOnTime(dueDate, new Date(payment.paidAt))
                    : false;
                  const overdue = !payment?.paidAt && dueDate <= today;

                  let bg = "cell-upcoming text-muted-foreground";
                  let icon = "–";
                  if (payment?.paidAt) {
                    bg = isLate ? "cell-late" : "cell-paid";
                    icon = "✓";
                  } else if (overdue) {
                    bg = "cell-overdue";
                    icon = "!";
                  }

                  const lateFee = isLate
                    ? computeLateFee(
                        payment?.expectedAmountCentavos ?? tenant.rentAmountCentavos,
                        payment?.lateFeePercent ?? tenant.lateFeePercent ?? "0"
                      )
                    : 0;

                  return (
                    <div
                      key={key}
                      className={`rounded-lg border p-2 text-center ${bg}`}
                      title={
                        payment?.paidAt
                          ? `Pagado ${formatES(new Date(payment.paidAt), "d MMM yyyy")}`
                          : overdue
                          ? "Vencido"
                          : "Pendiente"
                      }
                    >
                      <p className="text-xs font-semibold">{MONTH_NAMES_ES[m - 1]}</p>
                      <p className="text-base font-bold">{icon}</p>
                      {lateFee > 0 && (
                        <p className="text-xs">+{formatMXN(lateFee)}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Legend */}
          <div className="flex flex-wrap gap-3 pt-1 text-xs">
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border legend-dot-paid inline-block" /> Pagado a tiempo</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border legend-dot-late inline-block" /> Pagado con retraso</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border legend-dot-overdue inline-block" /> Vencido</span>
          </div>
        </div>

        {/* Payment detail list */}
        <div className="bg-card border border-card-border rounded-xl p-5 space-y-1">
          <h2 className="font-semibold text-foreground mb-3">Detalle de pagos</h2>
          <div className="divide-y divide-card-border">
            {[...periods].reverse().map(({ year, month }) => {
              const key = `${year}-${month}`;
              const payment = paymentMap.get(key);
              const dueDate = dueDateFor(tenant.rentSince, year, month);
              const isPaid = !!payment?.paidAt;
              const paidLate = isPaid && !wasOnTime(dueDate, new Date(payment!.paidAt!));
              const overdue = !isPaid && dueDate <= today;

              let statusLabel = "Pendiente";
              let statusClass = "badge-warning";
              if (isPaid && !paidLate) { statusLabel = "Pagado a tiempo"; statusClass = "badge-paid"; }
              else if (isPaid && paidLate) { statusLabel = "Pagado con retraso"; statusClass = "badge-late"; }
              else if (overdue) { statusLabel = "Vencido"; statusClass = "badge-overdue"; }

              const METHOD_LABEL: Record<string, string> = {
                efectivo: "Efectivo",
                transferencia: "Transferencia",
                deposito: "Depósito bancario",
                otro: "Otro",
              };

              return (
                <div key={key} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground text-sm">
                      {MONTH_NAMES_FULL[month - 1]} {year}
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded-full border flex-shrink-0 ${statusClass}`}>
                      {statusLabel}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Vencimiento</p>
                      <p className="text-foreground">{formatES(parseISO(dueDate), "d MMM yyyy")}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Monto</p>
                      <p className="font-semibold text-foreground">
                        {formatMXN(
                          payment?.paidAmountCentavos ??
                          payment?.expectedAmountCentavos ??
                          tenant.rentAmountCentavos
                        )}
                      </p>
                    </div>
                    {isPaid && payment?.paidAt && (
                      <div>
                        <p className="text-xs text-muted-foreground">Fecha de pago</p>
                        <p className="text-foreground">
                          {formatES(new Date(payment.paidAt), "d MMM yyyy")}
                        </p>
                      </div>
                    )}
                    {isPaid && payment?.paymentMethod && (
                      <div>
                        <p className="text-xs text-muted-foreground">Método</p>
                        <p className="text-foreground">
                          {METHOD_LABEL[payment.paymentMethod] ?? payment.paymentMethod}
                        </p>
                      </div>
                    )}
                    {isPaid && payment?.paymentReference && (
                      <div className="col-span-2">
                        <p className="text-xs text-muted-foreground">Referencia</p>
                        <p className="text-foreground">{payment.paymentReference}</p>
                      </div>
                    )}
                    {isPaid && payment?.note && (
                      <div className="col-span-2">
                        <p className="text-xs text-muted-foreground">Nota</p>
                        <p className="text-foreground">{payment.note}</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recibos — always visible */}
        <div className="bg-card border border-card-border rounded-xl p-5 space-y-4">
          <h2 className="font-semibold text-foreground">Recibos de servicios</h2>
          {bills.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <p className="text-3xl mb-2">🧾</p>
              <p className="text-sm">Sin recibos registrados</p>
            </div>
          ) : (
            Array.from(billsByType.entries()).map(([typeName, typeBills]) => (
              <div key={typeName} className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  {typeName}
                </p>
                {typeBills.map((b) => {
                  const periodLabel =
                    b.periodYear && b.periodMonth
                      ? `${MONTH_NAMES_FULL[b.periodMonth - 1]} ${b.periodYear}`
                      : null;
                  return (
                    <div
                      key={b.id}
                      className="flex items-center gap-3 p-3 rounded-lg border border-card-border"
                    >
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 ${
                          b.paid ? "bill-icon-paid" : "bill-icon-pending"
                        }`}
                      >
                        {b.paid ? "✓" : "–"}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          {periodLabel && (
                            <span className="text-sm font-medium">{periodLabel}</span>
                          )}
                          {b.amountCentavos != null && (
                            <span className="text-sm font-semibold">
                              {formatMXN(b.amountCentavos)}
                            </span>
                          )}
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full border ${
                              b.paid ? "badge-paid" : "badge-warning"
                            }`}
                          >
                            {b.paid ? "Pagado" : "Pendiente"}
                          </span>
                        </div>
                        {b.note && (
                          <p className="text-xs text-muted-foreground mt-0.5">{b.note}</p>
                        )}
                      </div>
                      {b.imageUrl && (
                        <a
                          href={b.imageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-primary underline flex-shrink-0"
                        >
                          Ver
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <p className="text-center text-xs text-muted-foreground pb-4">
          Este enlace es exclusivo para ti · RentMind
        </p>
      </div>
    </div>
  );
}
