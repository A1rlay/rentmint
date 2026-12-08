import { notFound } from "next/navigation";
import Image from "next/image";
import Logo from "@/app/_components/logo";
import { getPortalByToken } from "@/lib/dal";
import {
  allPeriodsFrom,
  dueDateFor,
  wasOnTime,
  computeLateFee,
  formatMXN,
  formatES,
  parseISO,
  todayMX,
} from "@/lib/dates";
import { nextCollection } from "@/lib/collection";
import type { RentPayment } from "@/lib/db";
import PaymentDetailList from "./_components/payment-detail-list";
import type { PaymentDetailItem } from "./_components/payment-detail-list";
import DocumentViewButton from "./_components/document-view-button";
import { IconDocument, IconReceipt } from "@/app/_components/icons";
import type { PortalData } from "@/lib/dal";
import AnnouncementContent from "@/app/(app)/groups/_components/announcement-content";
import { RECENT_DAYS, isRecent } from "@/app/(app)/groups/_components/board-format";

const LEASE_CATEGORY_LABELS: Record<string, string> = {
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

type Props = { params: Promise<{ token: string }> };

const MONTH_NAMES_ES = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
];

const MONTH_NAMES_FULL = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

/** Obligations shown before the customer has to ask for more. */
const PORTAL_HISTORY_PAGE = 10;

export default async function PortalPage({ params }: Props) {
  const { token } = await params;
  const data = await getPortalByToken(token);
  if (!data) notFound();

  const { tenant, payments, bills, leases, documents } = data;
  const currentLease = leases[0] ?? null;

  /**
   * A fixed-term agreement gets a plan summary; perpetual rent does not, and
   * must never be given an invented denominator. `paymentCount` is the only
   * thing that makes a plan finite, so it is the only thing consulted here.
   */
  const plan = tenant.paymentCount
    ? (() => {
        const settled = payments.filter((p) => p.paidAt);
        const outstanding = payments
          .filter((p) => !p.paidAt)
          .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
        return {
          total: tenant.paymentCount,
          paid: settled.length,
          // Money still owed on unsettled obligations, late fees excluded —
          // a customer chasing "how much is left" wants the principal figure.
          balanceCentavos: outstanding.reduce(
            (sum, p) => sum + p.expectedAmountCentavos,
            0
          ),
          next: outstanding[0] ?? null,
        };
      })()
    : null;
  const LEASE_CATEGORIES = new Set([
    "lease", "amendment", "inventory", "move_in_inspection", "move_out_inspection",
  ]);
  const leaseDocuments = documents.filter((d) => LEASE_CATEGORIES.has(d.category));
  const documentsById = new Map(documents.map((d) => [d.id, d]));

  const paymentMap = new Map<string, RentPayment>();
  for (const p of payments) {
    if (p.periodYear === null || p.periodMonth === null) continue;
    paymentMap.set(`${p.periodYear}-${p.periodMonth}`, p);
  }

  const periods = allPeriodsFrom(tenant.rentSince);
  const today = todayMX();

  // One answer shared with the owner's dashboard (lib/collection.ts), so a
  // weekly or quincenal plan is judged by its own due dates, not by months.
  const next = nextCollection(tenant, payments, today);
  const nextDueDate = next.upToDate ? null : next.dueDate;
  const color = next.upToDate ? "green" : next.color;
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

  /**
   * Group periods by year for the rent calendar, newest first — but only the
   * most recent PORTAL_HISTORY_PAGE of them.
   *
   * A tenant of several years produces one cell per month since move-in: a
   * 2019 move-in is 94 cells, which on a phone is an endless grid nobody
   * scrolls through. Slicing happens BEFORE grouping so a year heading only
   * exists when that year still has cells under it.
   */
  const orderedPeriods = [...periods].reverse();
  const recentPeriods = orderedPeriods.slice(0, PORTAL_HISTORY_PAGE);
  const olderPeriods = orderedPeriods.slice(PORTAL_HISTORY_PAGE);

  function groupByYear(list: { year: number; month: number }[]) {
    const m = new Map<number, { year: number; month: number }[]>();
    for (const p of list) {
      if (!m.has(p.year)) m.set(p.year, []);
      m.get(p.year)!.push(p);
    }
    return m;
  }

  const byYear = groupByYear(recentPeriods);
  const byYearOlder = groupByYear(olderPeriods);

  return (
    <div className="min-h-screen bg-muted">
      {/* Header */}
      <div className="bg-card border-b border-card-border px-6 py-4 flex items-center justify-between">
        <Logo className="h-9 w-auto" />
        {/* Not "del inquilino": the reader may be buying a car on credit. */}
        <span className="text-sm text-muted-foreground">Tu portal de pagos</span>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        {/* Tenant identity */}
        <div className="app-card p-6 flex items-center gap-4">
          <div className="relative w-16 h-16 rounded-full overflow-hidden bg-muted border border-card-border flex-shrink-0">
            {tenant.photoDocumentId ? (
              <Image
                src={`/api/documents/${tenant.photoDocumentId}?token=${token}`}
                alt={tenant.name}
                fill
                // unoptimized: /api/documents/[id] authorizes this request via
                // the ?token= query param, and next/image's internal fetch for
                // local sources drops the query string — the optimizer would
                // request the route with no token and get a 404. Same reason
                // the four owner-side call sites carry this flag.
                unoptimized
                className="object-cover"
                sizes="64px"
              />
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
              Tu cuenta con {tenant.ownerName}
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
                <p className="text-sm portal-text-green mt-0.5">Estás al corriente</p>
              )}
            </div>
            <div aria-hidden="true" className={`text-3xl px-4 py-2 rounded-xl border font-bold ${c.badge}`}>
              {color === "red" ? "!" : color === "yellow" ? "~" : "✓"}
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-tone-line flex gap-6 text-sm">
            {/* A financed customer is not a tenant: the vocabulary follows the
                agreement rather than the product's rental origins. */}
            <div>
              <p className="text-xs text-muted-foreground">
                {plan ? "Monto por pago" : "Renta mensual"}
              </p>
              <p className="font-semibold">{formatMXN(tenant.rentAmountCentavos)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">
                {plan ? "Cliente desde" : "Inquilino desde"}
              </p>
              <p className="font-semibold">{formatES(parseISO(tenant.rentSince), "d MMM yyyy")}</p>
            </div>
            {!plan && (
              <div>
                <p className="text-xs text-muted-foreground">Día de pago</p>
                <p className="font-semibold">Día {parseISO(tenant.rentSince).getDate()}</p>
              </div>
            )}
          </div>
        </div>

        {/* Avisos. Directly under the payment status — the reason the link was
            opened stays first on a phone — and above the long history, where
            an announcement would never be seen. Renders nothing for a customer
            without a group. */}
        <PortalAnnouncements
          ownerName={tenant.ownerName}
          group={data.group}
          announcements={data.announcements}
          hasMore={data.announcementsHasMore}
          failed={data.announcementsFailed}
        />

        {/* Plan de pagos — fixed-term agreements only. */}
        {plan && (
          <div className="app-card p-5 space-y-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="app-title text-base text-foreground">Tu plan de pagos</h2>
              <span className="text-sm font-semibold text-foreground tnum">
                {plan.paid} de {plan.total}
              </span>
            </div>

            <div
              className="h-2 rounded-full bg-muted overflow-hidden"
              role="img"
              aria-label={`${plan.paid} de ${plan.total} pagos cubiertos`}
            >
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.round((plan.paid / plan.total) * 100)}%` }}
              />
            </div>

            <div className="grid grid-cols-2 gap-4 pt-1">
              <div>
                <p className="text-xs text-muted-foreground">Saldo pendiente</p>
                <p className="text-xl font-bold text-foreground tnum">
                  {formatMXN(plan.balanceCentavos)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Pagos restantes</p>
                <p className="text-xl font-bold text-foreground tnum">
                  {plan.total - plan.paid}
                </p>
              </div>
            </div>

            {plan.next ? (
              <div className="pt-3 border-t border-card-border flex items-baseline justify-between gap-3">
                <span className="text-sm text-muted-foreground">Próximo pago</span>
                <span className="text-sm font-semibold text-foreground">
                  {formatMXN(plan.next.expectedAmountCentavos)} ·{" "}
                  {formatES(parseISO(String(plan.next.dueDate)), "d 'de' MMMM yyyy")}
                </span>
              </div>
            ) : (
              <p className="pt-3 border-t border-card-border text-sm portal-text-green font-semibold">
                Liquidado — no queda ningún pago pendiente.
              </p>
            )}
          </div>
        )}

        {/* A fixed-term plan lists its obligations in payment order. The month
            grid below is a rental artefact: a fortnightly plan puts two or
            three obligations inside one month and a 12-cell year has nowhere
            to show them, so it would silently hide payments the customer made. */}
        {plan && (
          <div className="app-card p-5 space-y-3">
            <h2 className="app-title text-base text-foreground">Historial de pagos</h2>
            <ul className="divide-y divide-card-border">
              {[...payments]
                .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))
                .slice(0, PORTAL_HISTORY_PAGE)
                .map((p) => {
                  const settled = Boolean(p.paidAt);
                  const abonado = p.paidAmountCentavos ?? 0;
                  const partial = !settled && abonado > 0;
                  return (
                    <li key={p.id} className="py-2.5 flex items-center gap-3">
                      <span className="text-xs text-muted-foreground w-10 flex-shrink-0 tnum">
                        {p.numero ?? "—"}
                      </span>
                      <span className="text-sm text-foreground flex-1 min-w-0 truncate">
                        {formatES(parseISO(String(p.dueDate)), "d MMM yyyy")}
                        {partial && (
                          <span className="text-xs text-muted-foreground">
                            {" "}· abonado {formatMXN(abonado)}
                          </span>
                        )}
                      </span>
                      <span className="text-sm font-semibold tnum flex-shrink-0">
                        {formatMXN(p.expectedAmountCentavos)}
                      </span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full border flex-shrink-0 ${
                          settled ? "badge-paid" : partial ? "badge-warning" : "badge-pending"
                        }`}
                      >
                        {settled ? "Pagado" : partial ? "Parcial" : "Pendiente"}
                      </span>
                    </li>
                  );
                })}
            </ul>

            {/* A native <details> rather than a client component: the rest of
                the schedule is progressive disclosure, not interactivity, and
                this keeps it working with no JavaScript at all. */}
            {payments.length > PORTAL_HISTORY_PAGE && (
              <details className="pt-1">
                <summary className="cursor-pointer text-sm font-medium text-primary">
                  Ver los {payments.length - PORTAL_HISTORY_PAGE} pagos restantes
                </summary>
                <ul className="divide-y divide-card-border mt-2">
                  {[...payments]
                    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))
                    .slice(PORTAL_HISTORY_PAGE)
                    .map((p) => {
                      const settled = Boolean(p.paidAt);
                      const abonado = p.paidAmountCentavos ?? 0;
                      const partial = !settled && abonado > 0;
                      return (
                        <li key={p.id} className="py-2.5 flex items-center gap-3">
                          <span className="text-xs text-muted-foreground w-10 flex-shrink-0 tnum">
                            {p.numero ?? "—"}
                          </span>
                          <span className="text-sm text-foreground flex-1 min-w-0 truncate">
                            {formatES(parseISO(String(p.dueDate)), "d MMM yyyy")}
                            {partial && (
                              <span className="text-xs text-muted-foreground">
                                {" "}· abonado {formatMXN(abonado)}
                              </span>
                            )}
                          </span>
                          <span className="text-sm font-semibold tnum flex-shrink-0">
                            {formatMXN(p.expectedAmountCentavos)}
                          </span>
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full border flex-shrink-0 ${
                              settled ? "badge-paid" : partial ? "badge-warning" : "badge-pending"
                            }`}
                          >
                            {settled ? "Pagado" : partial ? "Parcial" : "Pendiente"}
                          </span>
                        </li>
                      );
                    })}
                </ul>
              </details>
            )}
          </div>
        )}

        {/* Payment calendar — perpetual rent only. */}
        {!plan && (
        <div className="app-card p-5 space-y-4">
          <h2 className="app-title text-base text-foreground">Historial de pagos</h2>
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

          {olderPeriods.length > 0 && (
            <details className="pt-1">
              <summary className="cursor-pointer text-sm font-medium text-primary">
                Ver los {olderPeriods.length} meses anteriores
              </summary>
              <div className="space-y-4 mt-3">
          {Array.from(byYearOlder.entries()).map(([year, yearPeriods]) => (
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
              </div>
            </details>
          )}


          {/* Legend */}
          <div className="flex flex-wrap gap-3 pt-1 text-xs">
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border legend-dot-paid inline-block" /> Pagado a tiempo</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border legend-dot-late inline-block" /> Pagado con retraso</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border legend-dot-overdue inline-block" /> Vencido</span>
          </div>
        </div>
        )}

        {/* Payment detail list — perpetual rent only; the fixed-term plan
            already lists every obligation above. */}
        {!plan && (() => {
          const detailItems: PaymentDetailItem[] = [...periods].reverse().map(({ year, month }) => {
            const key = `${year}-${month}`;
            const payment = paymentMap.get(key);
            const dueDate = dueDateFor(tenant.rentSince, year, month);
            const isPaid = !!payment?.paidAt;
            const paidLate = isPaid && !wasOnTime(dueDate, new Date(payment!.paidAt!));
            const overdue = !isPaid && dueDate <= today;
            return {
              year,
              month,
              dueDate,
              isPaid,
              paidLate,
              overdue,
              amountCentavos:
                payment?.paidAmountCentavos ??
                payment?.expectedAmountCentavos ??
                tenant.rentAmountCentavos,
              paidAtStr: payment?.paidAt ? new Date(payment.paidAt).toISOString() : null,
              paymentMethod: payment?.paymentMethod ?? null,
              paymentReference: payment?.paymentReference ?? null,
              note: payment?.note ?? null,
              acknowledgedAt: payment?.acknowledgedAt
                ? new Date(payment.acknowledgedAt).toISOString()
                : null,
              acknowledgedByName: payment?.acknowledgedByName ?? null,
              acknowledgmentVerifiedAt: payment?.acknowledgmentVerifiedAt
                ? new Date(payment.acknowledgmentVerifiedAt).toISOString()
                : null,
            };
          });
          return (
            <div className="app-card p-5">
              <h2 className="app-title text-base text-foreground mb-3">Detalle de pagos</h2>
              <PaymentDetailList
                items={detailItems}
                token={token}
                tenantId={tenant.id}
                ownerName={tenant.ownerName}
              />
            </div>
          );
        })()}

        {/* Contrato */}
        <div className="app-card p-5 space-y-4">
          <h2 className="app-title text-base text-foreground">Contrato</h2>
          {!currentLease ? (
            <div className="text-center py-8 text-muted-foreground">
              <IconDocument className="h-8 w-8 mx-auto mb-2" />
              <p className="text-sm">
                Aún no hay un contrato cargado aquí. Si necesitas una copia, pídesela a{" "}
                {tenant.ownerName}.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Inicio</p>
                <p className="font-semibold text-foreground">
                  {formatES(parseISO(currentLease.startDate), "d MMM yyyy")}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Fin</p>
                <p className="font-semibold text-foreground">
                  {currentLease.endDate ? formatES(parseISO(currentLease.endDate), "d MMM yyyy") : "Indefinido"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Renta mensual</p>
                <p className="font-semibold text-foreground">{formatMXN(currentLease.monthlyRentCentavos)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Estado</p>
                <p className="font-semibold text-foreground">
                  {LEASE_STATUS_LABELS[currentLease.status] ?? currentLease.status}
                </p>
              </div>
            </div>
          )}

          {leaseDocuments.length > 0 && (
            <div className="border-t border-card-border pt-3 space-y-2">
              {leaseDocuments.map((d) => (
                <DocumentViewButton
                  key={d.id}
                  url={`/api/documents/${d.id}?token=${token}`}
                  mimeType={d.mimeType}
                  filename={d.filename}
                  label={LEASE_CATEGORY_LABELS[d.category] ?? d.category}
                  className="block text-sm text-primary hover:underline"
                />
              ))}
            </div>
          )}
        </div>

        {/* Recibos — always visible */}
        <div className="app-card p-5 space-y-4">
          <h2 className="app-title text-base text-foreground">Recibos de servicios</h2>
          {bills.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <IconReceipt className="h-8 w-8 mx-auto mb-2" />
              <p className="text-sm">
                Aquí aparecerán tus recibos de agua, luz u otros servicios cuando{" "}
                {tenant.ownerName} los cargue.
              </p>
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
                      {b.imageDocumentId && (
                        <DocumentViewButton
                          url={`/api/documents/${b.imageDocumentId}?token=${token}`}
                          mimeType={documentsById.get(b.imageDocumentId)?.mimeType ?? "application/pdf"}
                          filename="Recibo"
                          label="Ver"
                          className="text-xs text-primary underline flex-shrink-0"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <p className="text-center text-xs text-muted-foreground pb-4">
          Este enlace es personal: quien lo tenga puede ver esta información, así que no lo
          reenvíes. · RentMind
        </p>
      </div>
    </div>
  );
}

/** Announcements shown before the customer has to ask for the rest. */
const PORTAL_AVISOS_VISIBLE = 3;
/** Ceiling on what stays open when recent avisos are pulled out of the fold. */
const PORTAL_AVISOS_OPEN_MAX = 6;

/**
 * The customer's view of their group's avisos. Four states, decided by the
 * three portal fields and nothing else (contract §6):
 *
 *   no group                → nothing at all (not an empty state)
 *   group, load failed      → a message that it failed — never "no hay avisos"
 *   group, loaded, none     → one quiet line (there is nothing for them to do)
 *   group, loaded, some     → the list, in the order given (pinned first)
 *
 * Who is reading: someone on a phone who opened a WhatsApp link to see what
 * they owe. So the section answers, in this order, who is speaking (the
 * business name the portal already carries), to whom (the whole group — it is
 * not a private message), when, and what is new. There is no reply and no
 * "seen" state, so "new" means published in the last few days (`isRecent`).
 *
 * Only the first few are open; the rest sit behind a native <details>, as
 * the payment history does, so a busy group cannot push the payments off the
 * screen. A recent aviso is never left behind that fold: with three old
 * pinned ones above it, it would be the one thing the customer came back for
 * and the one thing hidden.
 */
function PortalAnnouncements({
  group,
  announcements,
  hasMore,
  failed,
  ownerName,
}: {
  group: PortalData["group"];
  announcements: PortalData["announcements"];
  hasMore: boolean;
  failed: boolean;
  ownerName: string;
}) {
  if (!group) return null;

  const items = announcements.map((a) => ({ ...a, fresh: isRecent(a.createdAt) }));
  const open = (a: (typeof items)[number], i: number) =>
    i < PORTAL_AVISOS_VISIBLE || (a.fresh && i < PORTAL_AVISOS_OPEN_MAX);
  const shown = items.filter(open);
  const rest = items.filter((a, i) => !open(a, i));
  const freshCount = items.filter((a) => a.fresh).length;

  const renderItem = (a: (typeof items)[number]) => {
    const headingId = `aviso-${a.id}`;
    return (
      <li key={a.id} className="py-4 first:pt-0 last:pb-0">
        <article aria-labelledby={headingId} className="space-y-2">
          <AnnouncementContent
            headingId={headingId}
            title={a.title}
            body={a.body}
            pinned={a.pinned}
            createdAt={a.createdAt}
            updatedAt={a.updatedAt}
            fresh={a.fresh}
          />
        </article>
      </li>
    );
  };

  const heading = (
    <div>
      <h2 id="avisos" className="app-title text-base text-foreground [overflow-wrap:anywhere]">
        Avisos de {ownerName}
      </h2>
      <p className="text-xs text-muted-foreground mt-0.5 [overflow-wrap:anywhere]">
        Para todos en {group.name}
        {!failed && freshCount > 0 && (
          <>
            {" · "}
            {freshCount === 1
              ? `1 nuevo en los últimos ${RECENT_DAYS} días`
              : `${freshCount} nuevos en los últimos ${RECENT_DAYS} días`}
          </>
        )}
      </p>
    </div>
  );

  // Nothing published yet: one line, no icon, no block. The customer cannot
  // do anything about it, so it only says the place exists.
  if (!failed && announcements.length === 0) {
    return (
      <section aria-labelledby="avisos" className="app-card px-5 py-4 space-y-1">
        {heading}
        <p className="text-sm text-muted-foreground">
          Aún no hay avisos. Cuando haya alguno, lo verás aquí.
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="avisos" className="app-card p-5 space-y-4">
      {heading}

      {failed ? (
        // Warning, not danger: this sits right under the payment status, and a
        // red box there reads as "something is wrong with my payments".
        <p role="alert" data-tone="warning" className="rounded-lg border px-4 py-3 text-sm tone-surface">
          No pudimos cargar los avisos en este momento. Tus pagos y el resto de esta página sí
          están completos. Vuelve a abrir tu enlace en unos minutos para verlos.
        </p>
      ) : (
        <>
          <ul className="divide-y divide-card-border">{shown.map(renderItem)}</ul>
          {rest.length > 0 && (
            <details className="border-t border-card-border pt-1">
              <summary className="cursor-pointer inline-flex items-center min-h-11 text-sm font-medium text-primary">
                {rest.length === 1
                  ? "Ver 1 aviso anterior"
                  : `Ver ${rest.length} avisos anteriores`}
              </summary>
              <ul className="divide-y divide-card-border mt-3">{rest.map(renderItem)}</ul>
            </details>
          )}
          {hasMore && (
            <p className="text-xs text-muted-foreground">
              Aquí se muestran los avisos más recientes. Si buscas uno más antiguo, pídeselo a{" "}
              {ownerName}.
            </p>
          )}
        </>
      )}
    </section>
  );
}
