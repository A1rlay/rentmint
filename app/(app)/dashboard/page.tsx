import Link from "next/link";
import Image from "next/image";
import { Suspense } from "react";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import {
  dueDateFor,
  collectionColor,
  allPeriodsFrom,
  formatMXN,
  todayMX,
  parseISO,
  differenceInCalendarDays,
  wasOnTime,
  formatES,
} from "@/lib/dates";
import DashboardControls from "./_components/dashboard-controls";
import { IconSearch, VerticalMark } from "@/app/_components/icons";

const MONTH_NAMES_FULL = [
  "Enero","Febrero","Marzo","Abril","Mayo","Junio",
  "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre",
];

type CollectionInfo = {
  dueDate: string;
  daysUntil: number;
  color: "green" | "yellow" | "red";
  label: string;
};

function getNextCollectionInfo(
  tenant: { rentSince: string },
  payments: Map<string, boolean>
): CollectionInfo {
  const today = todayMX();
  const todayDate = parseISO(today);
  const periods = allPeriodsFrom(tenant.rentSince);

  for (const { year, month } of periods) {
    const key = `${year}-${month}`;
    if (!payments.get(key)) {
      const dueDate = dueDateFor(tenant.rentSince, year, month);
      return {
        dueDate,
        daysUntil: differenceInCalendarDays(parseISO(dueDate), todayDate),
        color: collectionColor(dueDate),
        label: formatES(parseISO(dueDate), "d MMM yyyy"),
      };
    }
  }

  const now = parseISO(today);
  const nextYear = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  const nextMonth = now.getMonth() === 11 ? 1 : now.getMonth() + 2;
  const dueDate = dueDateFor(tenant.rentSince, nextYear, nextMonth);
  return {
    dueDate,
    daysUntil: differenceInCalendarDays(parseISO(dueDate), now),
    color: collectionColor(dueDate),
    label: formatES(parseISO(dueDate), "d MMM yyyy"),
  };
}

const colorClasses: Record<string, string> = {
  green: "badge-paid",
  yellow: "badge-warning",
  red: "badge-overdue",
};
const cardBorderClasses: Record<string, string> = {
  green: "accent-green",
  yellow: "accent-yellow",
  red: "accent-red",
};

type Props = {
  searchParams: Promise<{ q?: string; filter?: string; sort?: string }>;
};

export default async function DashboardPage({ searchParams }: Props) {
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const scoped = dalFor(session);
  const { q = "", filter = "all", sort = "added" } = await searchParams;

  const allTenants = await scoped.tenants.list();

  // `forTenant` deliberately returns MONTHLY rows only (period columns are
  // null for weekly/quincenal agreements). The month-keyed map that drives the
  // rental collection calendar still needs that narrowing — but progress,
  // balance and punctuality must count EVERY obligation, or a financed
  // customer with 22 of 36 payments settled reads as "0 de 36".
  const paymentsByTenant = await Promise.all(
    allTenants.map((t) =>
      scoped.payments.allForTenant(t.id).then((payments) => {
        const map = new Map<string, boolean>();
        for (const p of payments) {
          if (p.paidAt && p.periodYear !== null && p.periodMonth !== null) {
            map.set(`${p.periodYear}-${p.periodMonth}`, true);
          }
        }
        return { tenantId: t.id, map, payments };
      })
    )
  );
  const paymentsMap = new Map(paymentsByTenant.map((p) => [p.tenantId, p.map]));

  // ── Summary computations ──────────────────────────────────────────────────
  const today = todayMX();
  const [todayYear, todayMonth] = today.split("-").map(Number);
  let collectedThisMonth = 0;
  let overdueCount = 0;
  // What is actually due this calendar month, summed over real obligations.
  // Summing each customer's per-payment amount assumed one payment per month —
  // for a weekly plan that under-reports the month by a factor of four.
  let totalExpected = 0;

  for (const { tenantId, map, payments } of paymentsByTenant) {
    const t = allTenants.find((x) => x.id === tenantId)!;
    // Every obligation whose due date falls in the current calendar month,
    // regardless of cadence — a weekly plan has four or five of them.
    const prefix = `${todayYear}-${String(todayMonth).padStart(2, "0")}-`;
    const dueThisMonth = payments.filter((p) =>
      String(p.dueDate).startsWith(prefix)
    );
    for (const p of dueThisMonth) {
      totalExpected += p.expectedAmountCentavos;
      if (p.paidAt) collectedThisMonth += p.paidAmountCentavos ?? 0;
    }
    // Perpetual rent materialises its obligations lazily — a month nobody has
    // touched yet has no row at all. Counting only existing rows would report
    // "pendiente $0" for a landlord whose tenants all owe this month, which is
    // exactly backwards. A fixed-term plan never needs this: every one of its
    // obligations was written at creation.
    if (!t.paymentCount && dueThisMonth.length === 0) {
      totalExpected += t.rentAmountCentavos;
    }
    const info = getNextCollectionInfo(t, map);
    if (info.color === "red") overdueCount++;
  }

  // ── On-time payment rate per tenant ───────────────────────────────────────
  const onTimeRateMap = new Map<string, number | null>();
  for (const { tenantId, payments } of paymentsByTenant) {
    const paid = payments.filter((p) => !!p.paidAt);
    if (paid.length === 0) {
      onTimeRateMap.set(tenantId, null);
      continue;
    }
    const onTime = paid.filter((p) =>
      // Read the snapshotted due_date rather than recomputing it from the
      // move-in date: recomputing silently rewrites payment history whenever
      // the start date is edited, and is meaningless for non-monthly plans.
      wasOnTime(String(p.dueDate), new Date(p.paidAt!))
    ).length;
    onTimeRateMap.set(tenantId, Math.round((onTime / paid.length) * 100));
  }

  // ── Filter tenants ────────────────────────────────────────────────────────
  // Fixed-term progress. Only meaningful when the agreement has a payment
  // count — a perpetual rental has no denominator, and inventing one ("3 de 0")
  // is worse than showing nothing.
  const progressMap = new Map<string, { paid: number; total: number } | null>();
  for (const { tenantId, payments } of paymentsByTenant) {
    const t = allTenants.find((x) => x.id === tenantId)!;
    progressMap.set(
      tenantId,
      t.paymentCount
        ? { paid: payments.filter((p) => p.paidAt).length, total: t.paymentCount }
        : null
    );
  }

  const collectionInfoMap = new Map(
    allTenants.map((t) => [t.id, getNextCollectionInfo(t, paymentsMap.get(t.id) ?? new Map())])
  );

  let tenants = allTenants;
  if (q) {
    const lower = q.toLowerCase();
    tenants = tenants.filter(
      (t) =>
        t.name.toLowerCase().includes(lower) ||
        (t.address?.toLowerCase().includes(lower) ?? false)
    );
  }
  if (filter === "overdue") {
    tenants = tenants.filter((t) => collectionInfoMap.get(t.id)?.color === "red");
  } else if (filter === "unpaid") {
    tenants = tenants.filter((t) => {
      const key = `${todayYear}-${todayMonth}`;
      return !paymentsMap.get(t.id)?.get(key);
    });
  }

  tenants = [...tenants];
  if (sort === "name") {
    tenants.sort((a, b) => a.name.localeCompare(b.name));
  } else if (sort === "rent") {
    tenants.sort((a, b) => b.rentAmountCentavos - a.rentAmountCentavos);
  } else if (sort === "due") {
    tenants.sort((a, b) => {
      const da = collectionInfoMap.get(a.id)?.daysUntil ?? 999;
      const db = collectionInfoMap.get(b.id)?.daysUntil ?? 999;
      return da - db;
    });
  }

  const progressPct =
    totalExpected > 0
      ? Math.min(Math.round((collectedThisMonth / totalExpected) * 100), 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="app-title text-3xl text-foreground">{copy.listTitle}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {allTenants.length === 0
              ? `No tienes ${copy.customerPlural} registrados`
              : `${allTenants.length} ${allTenants.length === 1 ? copy.customer : copy.customerPlural}`}
          </p>
        </div>
        {/* Below `sm` the tab bar already carries "Agregar" as the product's
            one primary action, and a second copy of it here was both a
            competing control and the reason the title wrapped at 390px. The
            button exists only where there is no tab bar; "Reportes" is a tab
            there and "Archivados" is reachable from Cuenta, so nothing on this
            row is orphaned by hiding it. */}
        <div className="hidden sm:flex items-center gap-3">
          <Link
            href="/reports"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Reportes
          </Link>
          <Link
            href="/tenants/archived"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Archivados
          </Link>
          <Link
            href="/tenants/new"
            className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            + Nuevo {copy.customer}
          </Link>
        </div>
      </div>

      {/* Cash flow bar */}
      {allTenants.length > 0 && (
        <div className="app-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">
              {MONTH_NAMES_FULL[todayMonth - 1]} {todayYear}
            </p>
            <span className="text-xs text-muted-foreground">{progressPct}% cobrado</span>
          </div>
          <div className="h-2.5 bg-muted rounded-full overflow-hidden">
            <div
              className="app-rail__fill"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <div>
              <p className="text-xs text-muted-foreground">Cobrado</p>
              <p className="text-sm font-bold text-success tnum">{formatMXN(collectedThisMonth)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Pendiente</p>
              <p className="text-sm font-bold text-foreground tnum">
                {formatMXN(Math.max(totalExpected - collectedThisMonth, 0))}
              </p>
            </div>
            {overdueCount > 0 && (
              <div>
                <p className="text-xs text-muted-foreground">Vencidos</p>
                <p className="text-sm font-bold text-destructive tnum">{overdueCount}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Controls */}
      {allTenants.length > 0 && (
        <Suspense>
          <DashboardControls />
        </Suspense>
      )}

      {/* Empty state */}
      {allTenants.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <VerticalMark
            businessType={session.org.businessType}
            className="h-10 w-10 mx-auto mb-4 text-brand-text"
          />
          <p className="text-lg font-medium text-foreground">{copy.emptyTitle}</p>
          <p className="text-sm mt-1">{copy.emptyHint}</p>
          <Link
            href="/tenants/new"
            className="mt-5 inline-flex items-center justify-center rounded-lg bg-primary text-primary-foreground px-6 py-3 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            {copy.addCustomer}
          </Link>
        </div>
      ) : tenants.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <IconSearch className="h-8 w-8 mx-auto mb-3" />
          <p className="font-medium text-foreground">Sin resultados</p>
          <p className="text-sm mt-1">Prueba con otros filtros</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {tenants.map((tenant) => {
            const pMap = paymentsMap.get(tenant.id) ?? new Map();
            const collection =
              collectionInfoMap.get(tenant.id) ?? getNextCollectionInfo(tenant, pMap);
            const onTimeRate = onTimeRateMap.get(tenant.id) ?? null;

            return (
              <Link
                key={tenant.id}
                href={`/tenants/${tenant.id}`}
                className={`app-card overflow-hidden ${cardBorderClasses[collection.color]}`}
              >
                <div className="p-5 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="relative w-12 h-12 rounded-full overflow-hidden bg-muted flex-shrink-0">
                      {tenant.photoDocumentId ? (
                        <Image
                          src={`/api/documents/${tenant.photoDocumentId}`}
                          alt={tenant.name}
                          fill
                          // unoptimized: /api/documents/[id] is session-gated; next/image's
                          // internal fetch for local sources drops cookies, so the optimizer
                          // 400s. See tenant-photo-input.tsx for the full explanation.
                          unoptimized
                          className="object-cover"
                          sizes="48px"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xl font-bold text-muted-foreground">
                          {tenant.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">{tenant.name}</p>
                      <p className="text-xs text-muted-foreground truncate" title={tenant.address ?? undefined}>
                        {tenant.address ?? "—"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">{copy.amountLabel}</span>
                    <span className="font-semibold text-foreground tnum">
                      {formatMXN(tenant.rentAmountCentavos)}
                    </span>
                  </div>

                  {/* Only a finite plan gets a counter and a bar. */}
                  {progressMap.get(tenant.id) && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">
                          {copy.plan.paymentsRemainingLabel}
                        </span>
                        <span className="font-semibold text-foreground tnum">
                          {progressMap.get(tenant.id)!.paid} de{" "}
                          {progressMap.get(tenant.id)!.total}
                        </span>
                      </div>
                      <div
                        className="app-rail"
                        role="img"
                        aria-label={`${progressMap.get(tenant.id)!.paid} de ${
                          progressMap.get(tenant.id)!.total
                        } pagos cubiertos`}
                      >
                        <div
                          className="app-rail__fill"
                          style={{
                            width: `${Math.round(
                              (progressMap.get(tenant.id)!.paid /
                                progressMap.get(tenant.id)!.total) *
                                100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {onTimeRate !== null && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Puntualidad</span>
                      <span
                        className={`text-xs font-bold ${
                          onTimeRate >= 80
                            ? "text-success"
                            : onTimeRate >= 50
                            ? "text-warning"
                            : "text-destructive"
                        }`}
                      >
                        {onTimeRate}%
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{copy.plan.nextChargeLabel}</span>
                    <span
                      className={`text-xs font-semibold px-2 py-1 rounded-full border ${
                        colorClasses[collection.color]
                      }`}
                    >
                      {collection.color === "red" ? "Vencido" : collection.label}
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
