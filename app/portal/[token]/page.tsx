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
  format,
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
  const colorMap = {
    green: { bg: "bg-green-50 border-green-200", text: "text-green-700", badge: "bg-green-100 text-green-800 border-green-200" },
    yellow: { bg: "bg-yellow-50 border-yellow-200", text: "text-yellow-700", badge: "bg-yellow-100 text-yellow-800 border-yellow-200" },
    red: { bg: "bg-red-50 border-red-200", text: "text-red-700", badge: "bg-red-100 text-red-800 border-red-200" },
  };
  const c = colorMap[color];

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
                  Vence el {format(parseISO(nextDueDate), "d 'de' MMMM yyyy")}
                </p>
              )}
              {!nextDueDate && (
                <p className="text-sm text-green-700 mt-0.5">¡Todo al corriente!</p>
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
              <p className="font-semibold">{format(parseISO(tenant.rentSince), "d MMM yyyy")}</p>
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

                  let bg = "bg-muted border-card-border text-muted-foreground";
                  let icon = "–";
                  if (payment?.paidAt) {
                    bg = isLate
                      ? "bg-orange-100 border-orange-300 text-orange-700"
                      : "bg-green-100 border-green-300 text-green-700";
                    icon = "✓";
                  } else if (overdue) {
                    bg = "bg-red-100 border-red-300 text-red-700";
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
                          ? `Pagado ${format(new Date(payment.paidAt), "d MMM yyyy")}`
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
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-green-200 border border-green-300 inline-block" /> Pagado a tiempo</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-orange-200 border border-orange-300 inline-block" /> Pagado con retraso</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-200 border border-red-300 inline-block" /> Vencido</span>
          </div>
        </div>

        {/* Recibos */}
        {bills.length > 0 && (
          <div className="bg-card border border-card-border rounded-xl p-5 space-y-4">
            <h2 className="font-semibold text-foreground">Recibos de servicios</h2>
            {Array.from(billsByType.entries()).map(([typeName, typeBills]) => (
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
                          b.paid
                            ? "bg-green-100 text-green-700"
                            : "bg-yellow-50 text-yellow-700"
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
                              b.paid
                                ? "bg-green-100 text-green-700 border-green-200"
                                : "bg-yellow-50 text-yellow-700 border-yellow-200"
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
            ))}
          </div>
        )}

        <p className="text-center text-xs text-muted-foreground pb-4">
          Este enlace es exclusivo para ti · RentMind
        </p>
      </div>
    </div>
  );
}
