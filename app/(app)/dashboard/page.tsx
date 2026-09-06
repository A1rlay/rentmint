import Link from "next/link";
import Image from "next/image";
import { Suspense } from "react";
import { requireSession } from "@/lib/session";
import { dal } from "@/lib/dal";
import {
  dueDateFor,
  collectionColor,
  allPeriodsFrom,
  formatMXN,
  todayMX,
  parseISO,
  differenceInCalendarDays,
  format,
  wasOnTime,
} from "@/lib/dates";
import DashboardControls from "./_components/dashboard-controls";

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
        label: format(parseISO(dueDate), "d MMM yyyy"),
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
    label: format(parseISO(dueDate), "d MMM yyyy"),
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
  const { user } = await requireSession();
  const scoped = dal(user.id);
  const { q = "", filter = "all", sort = "added" } = await searchParams;

  const allTenants = await scoped.tenants.list();

  const paymentsByTenant = await Promise.all(
    allTenants.map((t) =>
      scoped.payments.forTenant(t.id).then((payments) => {
        const map = new Map<string, boolean>();
        for (const p of payments) {
          if (p.paidAt) map.set(`${p.periodYear}-${p.periodMonth}`, true);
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
  const totalExpected = allTenants.reduce((s, t) => s + t.rentAmountCentavos, 0);

  for (const { tenantId, map, payments } of paymentsByTenant) {
    const t = allTenants.find((x) => x.id === tenantId)!;
    const thisMonthPayment = payments.find(
      (p) => p.periodYear === todayYear && p.periodMonth === todayMonth
    );
    if (thisMonthPayment?.paidAt) {
      collectedThisMonth += thisMonthPayment.paidAmountCentavos ?? 0;
    }
    const info = getNextCollectionInfo(t, map);
    if (info.color === "red") overdueCount++;
  }

  // ── On-time payment rate per tenant ───────────────────────────────────────
  const onTimeRateMap = new Map<string, number | null>();
  for (const { tenantId, payments } of paymentsByTenant) {
    const t = allTenants.find((x) => x.id === tenantId)!;
    const paid = payments.filter((p) => !!p.paidAt);
    if (paid.length === 0) {
      onTimeRateMap.set(tenantId, null);
      continue;
    }
    const onTime = paid.filter((p) => {
      const due = dueDateFor(t.rentSince, p.periodYear, p.periodMonth);
      return wasOnTime(due, new Date(p.paidAt!));
    }).length;
    onTimeRateMap.set(tenantId, Math.round((onTime / paid.length) * 100));
  }

  // ── Filter tenants ────────────────────────────────────────────────────────
  const collectionInfoMap = new Map(
    allTenants.map((t) => [t.id, getNextCollectionInfo(t, paymentsMap.get(t.id) ?? new Map())])
  );

  let tenants = allTenants;
  if (q) {
    const lower = q.toLowerCase();
    tenants = tenants.filter(
      (t) =>
        t.name.toLowerCase().includes(lower) ||
        t.address.toLowerCase().includes(lower)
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
          <h1 className="text-2xl font-bold text-foreground">Tus Inquilinos</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {allTenants.length === 0
              ? "No tienes inquilinos registrados"
              : `${allTenants.length} inquilino${allTenants.length !== 1 ? "s" : ""}`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/reports"
            className="hidden sm:inline-flex text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Reportes
          </Link>
          <Link
            href="/tenants/archived"
            className="hidden sm:inline-flex text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Archivados
          </Link>
          <Link
            href="/tenants/new"
            className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            + Nuevo inquilino
          </Link>
        </div>
      </div>

      {/* Cash flow bar */}
      {allTenants.length > 0 && (
        <div className="bg-card border border-card-border rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">
              {MONTH_NAMES_FULL[todayMonth - 1]} {todayYear}
            </p>
            <span className="text-xs text-muted-foreground">{progressPct}% cobrado</span>
          </div>
          <div className="h-2.5 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full bg-primary rounded-full"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex gap-6">
            <div>
              <p className="text-xs text-muted-foreground">Cobrado</p>
              <p className="text-sm font-bold text-success">{formatMXN(collectedThisMonth)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Pendiente</p>
              <p className="text-sm font-bold text-foreground">
                {formatMXN(Math.max(totalExpected - collectedThisMonth, 0))}
              </p>
            </div>
            {overdueCount > 0 && (
              <div>
                <p className="text-xs text-muted-foreground">Vencidos</p>
                <p className="text-sm font-bold text-destructive">{overdueCount}</p>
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
        <div className="text-center py-20 text-muted-foreground">
          <p className="text-4xl mb-4">🏠</p>
          <p className="text-lg font-medium">Aún no tienes inquilinos</p>
          <p className="text-sm mt-1">Agrega tu primer inquilino para comenzar</p>
          <Link
            href="/tenants/new"
            className="mt-4 inline-block rounded-lg bg-primary text-primary-foreground px-6 py-2 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Agregar inquilino
          </Link>
        </div>
      ) : tenants.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <p className="text-3xl mb-3">🔍</p>
          <p className="font-medium">Sin resultados</p>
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
                className={`bg-card rounded-xl border border-card-border shadow-sm hover:shadow-md transition-shadow overflow-hidden ${cardBorderClasses[collection.color]}`}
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
                      <p className="text-xs text-muted-foreground truncate" title={tenant.address}>
                        {tenant.address}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Renta mensual</span>
                    <span className="font-semibold text-foreground">
                      {formatMXN(tenant.rentAmountCentavos)}
                    </span>
                  </div>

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
                    <span className="text-sm text-muted-foreground">Próximo cobro</span>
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
