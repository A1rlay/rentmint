import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { requireSession } from "@/lib/session";
import { dal } from "@/lib/dal";
import { Suspense } from "react";
import PaymentCalendar from "./_components/payment-calendar";
import {
  allPeriodsFrom,
  dueDateFor,
  formatMXN,
  collectionColor,
  format,
  parseISO,
} from "@/lib/dates";
import type { RentPayment, Tenant } from "@/lib/db";
import ArchiveButton from "./_components/archive-button";

type Props = {
  params: Promise<{ id: string }>;
};

export default async function TenantDetailPage({ params }: Props) {
  const { id } = await params;
  const { user } = await requireSession();
  const scoped = dal(user.id);

  const [tenant, payments] = await Promise.all([
    scoped.tenants.get(id),
    scoped.payments.forTenant(id),
  ]);

  if (!tenant) notFound();

  const paymentMap = new Map<string, RentPayment>();
  for (const p of payments) {
    paymentMap.set(`${p.periodYear}-${p.periodMonth}`, p);
  }

  const periods = allPeriodsFrom(tenant.rentSince);

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Profile header */}
      <div className="bg-card border border-card-border rounded-xl p-6 flex flex-col sm:flex-row gap-6">
        <div className="relative w-24 h-24 rounded-full overflow-hidden bg-muted flex-shrink-0 border border-card-border self-center sm:self-start">
          {tenant.photoUrl ? (
            <Image
              src={tenant.photoUrl}
              alt={tenant.name}
              fill
              className="object-cover"
              sizes="96px"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-3xl font-bold text-muted-foreground">
              {tenant.name.charAt(0).toUpperCase()}
            </div>
          )}
        </div>

        <div className="flex-1 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-foreground">{tenant.name}</h1>
              <p className="text-sm text-muted-foreground">{tenant.address}</p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <Link
                href={`/tenants/${id}/edit`}
                className="text-sm border border-card-border rounded-lg px-3 py-1.5 text-foreground hover:bg-muted transition-colors"
              >
                Editar
              </Link>
              <ArchiveButton tenantId={id} />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Stat label="Renta mensual" value={formatMXN(tenant.rentAmountCentavos)} />
            <Stat
              label="Inquilino desde"
              value={format(parseISO(tenant.rentSince), "d MMM yyyy")}
            />
            <Stat
              label="Día de cobro"
              value={`Día ${parseISO(tenant.rentSince).getDate()}`}
            />
            <Stat
              label="Recargo por mora"
              value={
                Number(tenant.lateFeePercent) > 0
                  ? `${tenant.lateFeePercent}%${tenant.lateFeeGraceDays ? ` (${tenant.lateFeeGraceDays}d gracia)` : ""}`
                  : "Sin recargo"
              }
            />
          </div>
        </div>
      </div>

      {/* Payment calendar */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-foreground">
          Historial de pagos
        </h2>
        <Suspense
          fallback={
            <div className="text-sm text-muted-foreground">Cargando…</div>
          }
        >
          <PaymentCalendar
            tenantId={id}
            tenant={tenant}
            periods={periods}
            paymentMap={Object.fromEntries(paymentMap)}
          />
        </Suspense>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}
