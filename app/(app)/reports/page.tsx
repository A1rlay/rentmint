import Link from "next/link";
import { IconArrowLeft, IconChart } from "@/app/_components/icons";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import {
  dueDateFor,
  wasOnTime,
  formatMXN,
  todayMX,
} from "@/lib/dates";

const MONTH_SHORT = [
  "Ene","Feb","Mar","Abr","May","Jun",
  "Jul","Ago","Sep","Oct","Nov","Dic",
];

/**
 * Categorical series colours for the income chart.
 *
 * Anchored on the brand navy and walked around the wheel at roughly even
 * spacing. The values are tokens (--chart-1…10 in app/globals.css) because no
 * single hex holds up on both grounds: the navy that reads on warm paper is
 * 1.6:1 against the dark surface, so each palette supplies its own ramp, and
 * the light ramp is exactly the colours that used to be written here. The default Tailwind
 * ramp (#3b82f6 et al.) reads as a different product from the rest of the app.
 *
 * Deliberately NOT the semantic red/amber/green: those mean overdue, at-risk
 * and settled everywhere else, and a tenant tinted red purely by list position
 * would look delinquent.
 */
const TENANT_COLORS = [
  "var(--chart-1)", // brand navy
  "var(--chart-2)", // teal
  "var(--chart-3)", // plum
  "var(--chart-4)", // ochre
  "var(--chart-5)", // pine
  "var(--chart-6)", // wine
  "var(--chart-7)", // brand mid
  "var(--chart-8)", // slate blue
  "var(--chart-9)", // bronze
  "var(--chart-10)", // iris
];

const CHART_HEIGHT = 160;

function fmtCompact(centavos: number): string {
  const p = centavos / 100;
  if (p >= 1_000_000) return `$${(p / 1_000_000).toFixed(1)}M`;
  if (p >= 10_000)    return `$${Math.round(p / 1_000)}k`;
  if (p >= 1_000)     return `$${(p / 1_000).toFixed(1)}k`;
  return `$${Math.round(p)}`;
}

export default async function ReportsPage() {
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const scoped = dalFor(session);

  const tenants = await scoped.tenants.list();

  if (tenants.length === 0) {
    return (
      <div className="space-y-6">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 -ml-2 px-2 min-h-11 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <IconArrowLeft className="h-4 w-4" />
          Inicio
        </Link>
        <h1 className="app-title text-3xl text-foreground">Reportes</h1>
        <div className="text-center py-16 text-muted-foreground">
          <IconChart className="h-10 w-10 mx-auto mb-4" />
          <p className="font-medium text-foreground">Aún no hay nada que reportar</p>
          <p className="text-sm mt-1 max-w-md mx-auto">
            Aquí verás cuánto cobraste cada mes y qué tan puntual paga cada {copy.customer}. Se
            llena solo conforme registras pagos; el primer paso es dar de alta a tus{" "}
            {copy.customerPlural}.
          </p>
          <Link
            href="/tenants/new"
            className="mt-5 inline-flex items-center justify-center rounded-lg bg-primary text-primary-foreground px-6 py-3 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            {copy.addCustomer}
          </Link>
        </div>
      </div>
    );
  }

  const allPaymentData = await Promise.all(
    tenants.map((t) =>
      scoped.payments.forTenant(t.id).then((payments) => ({ tenant: t, payments }))
    )
  );

  const today = todayMX();
  const [todayYear, todayMonth] = today.split("-").map(Number);

  // Last 12 months including current month
  const months: { year: number; month: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    let m = todayMonth - i;
    let y = todayYear;
    while (m < 1) { m += 12; y--; }
    months.push({ year: y, month: m });
  }

  // Assign a stable color to each tenant
  const tenantColor = new Map<string, string>(
    tenants.map((t, i) => [t.id, TENANT_COLORS[i % TENANT_COLORS.length]])
  );

  // Build chart data per month
  const chartData = months.map(({ year, month }) => {
    const byTenant = allPaymentData.flatMap(({ tenant, payments }) => {
      const p = payments.find(
        (p) => p.periodYear === year && p.periodMonth === month && !!p.paidAt
      );
      if (!p || !p.paidAmountCentavos) return [];
      return [
        {
          tenantId: tenant.id,
          name: tenant.name,
          amountCentavos: p.paidAmountCentavos,
          color: tenantColor.get(tenant.id) ?? "var(--chart-1)",
        },
      ];
    });

    return {
      year,
      month,
      totalCentavos: byTenant.reduce((s, t) => s + t.amountCentavos, 0),
      byTenant,
    };
  });

  const maxCentavos = Math.max(...chartData.map((m) => m.totalCentavos), 1);

  // Year-to-date totals
  const ytdMonths = chartData.filter((m) => m.year === todayYear);
  const yearTotal = ytdMonths.reduce((s, m) => s + m.totalCentavos, 0);
  const monthsWithIncome = chartData.filter((m) => m.totalCentavos > 0).length;
  const avgMonthly = monthsWithIncome > 0 ? Math.round(yearTotal / monthsWithIncome) : 0;

  // On-time rate per tenant (all-time)
  const onTimeStats = allPaymentData.map(({ tenant, payments }) => {
    const paid = payments.filter((p) => !!p.paidAt);
    if (paid.length === 0) return { tenant, rate: null, paidCount: 0 };
    const onTime = paid.filter((p) => {
      const due = dueDateFor(tenant.rentSince, p.periodYear, p.periodMonth);
      return wasOnTime(due, new Date(p.paidAt!));
    }).length;
    return {
      tenant,
      rate: Math.round((onTime / paid.length) * 100),
      paidCount: paid.length,
    };
  }).filter((s) => s.paidCount > 0);

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="flex items-center gap-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 -ml-2 px-2 min-h-11 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <IconArrowLeft className="h-4 w-4" />
          Inicio
        </Link>
      </div>

      <div>
        <h1 className="app-title text-3xl text-foreground">Reportes</h1>
        <p className="text-sm text-muted-foreground mt-1">Últimos 12 meses</p>
      </div>

      {/* Income timeline */}
      <div className="app-card p-5 space-y-5">
        <h2 className="app-title text-base text-foreground">Ingresos cobrados</h2>
        {/* Customers exist but nothing has been collected in the window: an
            empty chart with no words reads as a broken one. */}
        {monthsWithIncome === 0 && (
          <p className="text-sm text-muted-foreground">
            Aún no hay pagos registrados en estos 12 meses. En cuanto registres el primero desde la
            página de un {copy.customer}, aparecerá aquí.
          </p>
        )}

        {/* Bar chart */}
        <div>
          <div className="flex gap-3">
            {/* Y-axis labels */}
            <div
              className="flex flex-col justify-between text-right flex-shrink-0 pb-px"
              style={{ height: `${CHART_HEIGHT}px`, width: "3.5rem" }}
            >
              <span className="text-[10px] text-muted-foreground leading-none">
                {fmtCompact(maxCentavos)}
              </span>
              <span className="text-[10px] text-muted-foreground leading-none">
                {fmtCompact(Math.round(maxCentavos / 2))}
              </span>
              <span className="text-[10px] text-muted-foreground leading-none">$0</span>
            </div>

            {/* Chart area */}
            <div className="flex-1 relative">
              {/* Horizontal guide lines */}
              <div
                className="absolute inset-x-0 flex flex-col justify-between pointer-events-none"
                style={{ height: `${CHART_HEIGHT}px` }}
              >
                <div className="border-t border-dashed border-card-border" />
                <div className="border-t border-dashed border-card-border" />
                <div className="border-t border-card-border" />
              </div>

              <div
                className="flex items-end gap-1"
                style={{ height: `${CHART_HEIGHT}px` }}
                role="img"
                aria-label="Gráfica de ingresos por mes"
              >
            {chartData.map((m) => {
              const barPx =
                m.totalCentavos > 0
                  ? Math.max(
                      Math.round((m.totalCentavos / maxCentavos) * CHART_HEIGHT),
                      6
                    )
                  : 0;
              const isCurrent = m.year === todayYear && m.month === todayMonth;

              return (
                <div
                  key={`${m.year}-${m.month}`}
                  className="flex-1 flex flex-col justify-end"
                  title={`${MONTH_SHORT[m.month - 1]} ${m.year}: ${formatMXN(m.totalCentavos)}`}
                >
                  {barPx > 0 ? (
                    <div
                      className={`flex flex-col-reverse overflow-hidden rounded-t-sm ${isCurrent ? "opacity-60" : ""}`}
                      style={{ height: `${barPx}px` }}
                    >
                      {m.byTenant.map((seg) => (
                        <div
                          key={seg.tenantId}
                          style={{
                            flex: seg.amountCentavos,
                            backgroundColor: seg.color,
                          }}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="h-px bg-card-border" />
                  )}
                </div>
              );
            })}
              </div>
            </div>{/* chart area */}
          </div>{/* flex gap-3 */}

          {/* X-axis labels — offset to align with bars, not y-axis */}
          <div className="flex gap-1 mt-2 border-t border-card-border pt-2 ml-[3.8rem]">
            {chartData.map((m) => {
              const isCurrent = m.year === todayYear && m.month === todayMonth;
              return (
                <div
                  key={`${m.year}-${m.month}`}
                  className={`flex-1 text-center leading-tight ${
                    isCurrent ? "text-primary" : "text-muted-foreground"
                  }`}
                >
                  <p className="text-[10px] font-medium truncate">
                    {MONTH_SHORT[m.month - 1]}
                  </p>
                  {m.year !== todayYear && (
                    <p className="text-[9px]">{m.year % 100}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {tenants.map((t) => (
            <div key={t.id} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                className="w-2.5 h-2.5 rounded-sm flex-shrink-0"
                style={{ backgroundColor: tenantColor.get(t.id) }}
              />
              {t.name}
            </div>
          ))}
          {chartData.some((m) => m.year === todayYear && m.month === todayMonth) && (
            <p className="text-xs text-muted-foreground w-full">
              El mes actual se muestra atenuado porque aún no termina.
            </p>
          )}
        </div>
      </div>

      {/* Year summary cards — 2-up on narrow phones (3-up truncated the peso
          amounts, e.g. "$46,200.00" clipped to "$46,20…"), 3-up from sm+. */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="app-card p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Total {todayYear}</p>
          <p className="text-base font-bold text-success truncate">{formatMXN(yearTotal)}</p>
        </div>
        <div className="app-card p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Promedio mensual</p>
          <p className="text-base font-bold text-foreground truncate">{formatMXN(avgMonthly)}</p>
        </div>
        <div className="col-span-2 sm:col-span-1 app-card p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Meses cobrados</p>
          <p className="text-base font-bold text-foreground">{monthsWithIncome} / 12</p>
        </div>
      </div>

      {/* On-time rate per tenant */}
      {onTimeStats.length > 0 && (
        <div className="app-card p-5 space-y-4">
          <h2 className="app-title text-base text-foreground">Puntualidad por {copy.customer}</h2>
          <div className="space-y-3">
            {onTimeStats
              .sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0))
              .map(({ tenant, rate, paidCount }) => (
                <div key={tenant.id} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-foreground font-medium">{tenant.name}</span>
                    <span
                      className={`text-xs font-bold ${
                        (rate ?? 0) >= 80
                          ? "text-success"
                          : (rate ?? 0) >= 50
                          ? "text-warning"
                          : "text-destructive"
                      }`}
                    >
                      {rate}%
                    </span>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        (rate ?? 0) >= 80
                          ? "bg-success"
                          : (rate ?? 0) >= 50
                          ? "bg-warning"
                          : "bg-destructive"
                      }`}
                      style={{ width: `${rate ?? 0}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {paidCount} pago{paidCount !== 1 ? "s" : ""} registrado{paidCount !== 1 ? "s" : ""}
                  </p>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
