import Link from "next/link";
import Image from "next/image";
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
} from "@/lib/dates";

function getNextCollectionInfo(
  tenant: Awaited<ReturnType<ReturnType<typeof dal>["tenants"]["list"]>>[number],
  payments: Map<string, boolean>
) {
  const today = todayMX();
  const todayDate = parseISO(today);
  const periods = allPeriodsFrom(tenant.rentSince);

  // Find earliest period that has no paid payment
  for (const { year, month } of periods) {
    const key = `${year}-${month}`;
    const paid = payments.get(key) ?? false;
    if (!paid) {
      const dueDate = dueDateFor(tenant.rentSince, year, month);
      return {
        dueDate,
        daysUntil: differenceInCalendarDays(parseISO(dueDate), todayDate),
        color: collectionColor(dueDate),
        label: format(parseISO(dueDate), "d MMM yyyy", { locale: undefined }),
      };
    }
  }

  // All past periods paid — show next upcoming period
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
  green: "bg-green-100 text-green-800 border-green-200",
  yellow: "bg-yellow-100 text-yellow-800 border-yellow-200",
  red: "bg-red-100 text-red-800 border-red-200",
};

const cardBorderClasses: Record<string, string> = {
  green: "border-l-4 border-l-green-500",
  yellow: "border-l-4 border-l-yellow-500",
  red: "border-l-4 border-l-red-500",
};

export default async function DashboardPage() {
  const { user } = await requireSession();
  const scoped = dal(user.id);

  const tenants = await scoped.tenants.list();

  // Fetch all payments for all tenants to compute "next collection"
  const paymentsByTenant = await Promise.all(
    tenants.map((t) =>
      scoped.payments.forTenant(t.id).then((payments) => {
        const map = new Map<string, boolean>();
        for (const p of payments) {
          if (p.paidAt) map.set(`${p.periodYear}-${p.periodMonth}`, true);
        }
        return { tenantId: t.id, map };
      })
    )
  );

  const paymentsMap = new Map(paymentsByTenant.map((p) => [p.tenantId, p.map]));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Tus Inquilinos</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {tenants.length === 0
              ? "No tienes inquilinos registrados"
              : `${tenants.length} inquilino${tenants.length !== 1 ? "s" : ""}`}
          </p>
        </div>
        <Link
          href="/tenants/new"
          className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          + Nuevo inquilino
        </Link>
      </div>

      {tenants.length === 0 ? (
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
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {tenants.map((tenant) => {
            const pMap = paymentsMap.get(tenant.id) ?? new Map();
            const collection = getNextCollectionInfo(tenant, pMap);

            return (
              <Link
                key={tenant.id}
                href={`/tenants/${tenant.id}`}
                className={`bg-card rounded-xl border border-card-border shadow-sm hover:shadow-md transition-shadow overflow-hidden ${cardBorderClasses[collection.color]}`}
              >
                <div className="p-5 space-y-4">
                  {/* Header: photo + name */}
                  <div className="flex items-center gap-3">
                    <div className="relative w-12 h-12 rounded-full overflow-hidden bg-muted flex-shrink-0">
                      {tenant.photoUrl ? (
                        <Image
                          src={tenant.photoUrl}
                          alt={tenant.name}
                          fill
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
                      <p className="font-semibold text-foreground truncate">
                        {tenant.name}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {tenant.address}
                      </p>
                    </div>
                  </div>

                  {/* Rent info */}
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Renta mensual</span>
                    <span className="font-semibold text-foreground">
                      {formatMXN(tenant.rentAmountCentavos)}
                    </span>
                  </div>

                  {/* Since */}
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Desde</span>
                    <span className="text-foreground">
                      {format(parseISO(tenant.rentSince), "d MMM yyyy")}
                    </span>
                  </div>

                  {/* Next collection */}
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">
                      Próximo cobro
                    </span>
                    <span
                      className={`text-xs font-semibold px-2 py-1 rounded-full border ${colorClasses[collection.color]}`}
                    >
                      {collection.color === "red"
                        ? "Vencido"
                        : collection.label}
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
