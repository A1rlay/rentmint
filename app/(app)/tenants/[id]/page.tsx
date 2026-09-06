import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Suspense } from "react";
import { requireSession } from "@/lib/session";
import { dal } from "@/lib/dal";
import PaymentCalendar from "./_components/payment-calendar";
import RecibosTab from "./_components/recibos-tab";
import LeaseTab from "./_components/lease-tab";
import CommunicationsTab from "./_components/communications-tab";
import TimelineTab from "./_components/timeline-tab";
import ArchiveButton from "./_components/archive-button";
import InviteLink from "./_components/invite-link";
import ReminderButton from "./_components/reminder-button";
import {
  allPeriodsFrom,
  formatMXN,
  formatES,
  formatPhone,
  parseISO,
} from "@/lib/dates";
import type { RentPayment } from "@/lib/db";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
};

export default async function TenantDetailPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { tab = "pagos" } = await searchParams;
  const { user } = await requireSession();
  const scoped = dal(user.id);

  const [tenant, payments, bills, billTypes, leases, tenantDocuments, communications, timeline] =
    await Promise.all([
      scoped.tenants.get(id),
      scoped.payments.forTenant(id),
      scoped.bills.forTenant(id),
      scoped.billTypes.list(),
      scoped.leases.forTenant(id),
      scoped.documents.forTenant(id),
      scoped.communications.forTenant(id),
      scoped.timeline(id),
    ]);
  const LEASE_CATEGORIES = new Set([
    "lease", "amendment", "inventory", "move_in_inspection", "move_out_inspection",
  ]);
  const leaseDocuments = tenantDocuments.filter((d) => LEASE_CATEGORIES.has(d.category));
  const documentsByCommunication: Record<string, typeof tenantDocuments> = {};
  for (const d of tenantDocuments) {
    if (d.relatedType !== "communicationLog" || !d.relatedId) continue;
    (documentsByCommunication[d.relatedId] ??= []).push(d);
  }
  const documentsById = new Map(tenantDocuments.map((d) => [d.id, d]));

  if (!tenant) notFound();

  const paymentMap = new Map<string, RentPayment>();
  for (const p of payments) {
    paymentMap.set(`${p.periodYear}-${p.periodMonth}`, p);
  }

  const periods = allPeriodsFrom(tenant.rentSince);

  const outstandingCentavos = periods.reduce((sum, { year, month }) => {
    const p = paymentMap.get(`${year}-${month}`);
    if (p?.paidAt) return sum;
    return sum + (p?.expectedAmountCentavos ?? tenant.rentAmountCentavos);
  }, 0);

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Profile header */}
      <div className="bg-card border border-card-border rounded-xl p-6 flex flex-col sm:flex-row gap-6">
        <div className="relative w-24 h-24 rounded-full overflow-hidden bg-muted flex-shrink-0 border border-card-border self-center sm:self-start">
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
              sizes="96px"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-3xl font-bold text-muted-foreground">
              {tenant.name.charAt(0).toUpperCase()}
            </div>
          )}
        </div>

        <div className="flex-1 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4">
            <div>
              <h1 className="text-2xl font-bold text-foreground">{tenant.name}</h1>
              <p className="text-sm text-muted-foreground">{tenant.address}</p>
              {tenant.phone && (
                <a
                  href={`tel:${tenant.phone}`}
                  className="text-xs text-primary hover:underline mt-0.5 inline-block"
                >
                  {formatPhone(tenant.phone)}
                </a>
              )}
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <ReminderButton tenantId={id} hasPhone={!!tenant.phone} />
              <a
                href={`/tenants/${id}/export`}
                className="text-xs sm:text-sm border border-card-border rounded-lg px-2.5 sm:px-3 py-1 sm:py-1.5 text-foreground hover:bg-muted transition-colors"
              >
                ⬇ Expediente
              </a>
              <a
                href={`/tenants/${id}/export-csv`}
                className="text-xs sm:text-sm border border-card-border rounded-lg px-2.5 sm:px-3 py-1 sm:py-1.5 text-foreground hover:bg-muted transition-colors"
              >
                ⬇ CSV
              </a>
              <Link
                href={`/tenants/${id}/edit`}
                className="text-xs sm:text-sm border border-card-border rounded-lg px-2.5 sm:px-3 py-1 sm:py-1.5 text-foreground hover:bg-muted transition-colors"
              >
                Editar
              </Link>
              <ArchiveButton tenantId={id} />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            <Stat label="Renta mensual" value={formatMXN(tenant.rentAmountCentavos)} />
            <Stat
              label="Inquilino desde"
              value={formatES(parseISO(tenant.rentSince), "d MMM yyyy")}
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
            <Stat
              label="Saldo pendiente"
              value={formatMXN(outstandingCentavos)}
              highlight={outstandingCentavos > 0}
            />
          </div>
        </div>
      </div>

      {/* Invite link */}
      <InviteLink
        tenantId={id}
        currentToken={tenant.inviteToken ?? null}
        expiresAt={tenant.inviteExpiresAt ? new Date(tenant.inviteExpiresAt) : null}
      />

      {/* Tabs */}
      <div>
        <div className="flex overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 border-b border-card-border mb-6">
          <TabLink href={`/tenants/${id}?tab=pagos`} active={tab === "pagos"}>
            Historial de pagos
          </TabLink>
          <TabLink href={`/tenants/${id}?tab=recibos`} active={tab === "recibos"}>
            Recibos
            {bills.length > 0 && (
              <span className="ml-2 text-xs bg-muted text-muted-foreground rounded-full px-1.5 py-0.5">
                {bills.length}
              </span>
            )}
          </TabLink>
          <TabLink href={`/tenants/${id}?tab=contrato`} active={tab === "contrato"}>
            Contrato
          </TabLink>
          <TabLink href={`/tenants/${id}?tab=comunicaciones`} active={tab === "comunicaciones"}>
            Comunicaciones
            {communications.length > 0 && (
              <span className="ml-2 text-xs bg-muted text-muted-foreground rounded-full px-1.5 py-0.5">
                {communications.length}
              </span>
            )}
          </TabLink>
          <TabLink href={`/tenants/${id}?tab=cronologia`} active={tab === "cronologia"}>
            Cronología
          </TabLink>
        </div>

        {tab === "pagos" && (
          <Suspense fallback={<div className="text-sm text-muted-foreground">Cargando…</div>}>
            <PaymentCalendar
              tenantId={id}
              tenant={tenant}
              periods={periods}
              paymentMap={Object.fromEntries(paymentMap)}
            />
          </Suspense>
        )}

        {tab === "recibos" && (
          <RecibosTab
            tenantId={id}
            bills={bills.map((b) => ({
              ...b,
              periodYear: b.periodYear ?? null,
              periodMonth: b.periodMonth ?? null,
              amountCentavos: b.amountCentavos ?? null,
              imageUrl: b.imageDocumentId ? `/api/documents/${b.imageDocumentId}` : null,
              imageMimeType: b.imageDocumentId ? documentsById.get(b.imageDocumentId)?.mimeType ?? null : null,
              paidAt: b.paidAt ?? null,
              note: b.note ?? null,
            }))}
            billTypes={billTypes}
          />
        )}

        {tab === "contrato" && (
          <LeaseTab tenantId={id} leases={leases} documents={leaseDocuments} />
        )}

        {tab === "comunicaciones" && (
          <CommunicationsTab
            tenantId={id}
            communications={communications}
            documentsByCommunication={documentsByCommunication}
          />
        )}

        {tab === "cronologia" && <TimelineTab entries={timeline} />}
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-sm font-semibold ${highlight ? "text-destructive" : "text-foreground"}`}>
        {value}
      </p>
    </div>
  );
}

function TabLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={`flex-shrink-0 whitespace-nowrap px-3 sm:px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
        active
          ? "border-primary text-primary"
          : "border-transparent text-muted-foreground hover:text-foreground"
      }`}
    >
      {children}
    </Link>
  );
}
