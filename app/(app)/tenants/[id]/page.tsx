import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Suspense } from "react";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import PaymentCalendar from "./_components/payment-calendar";
import InstallmentList from "./_components/installment-list";
import RecibosTab from "./_components/recibos-tab";
import LeaseTab from "./_components/lease-tab";
import type { LeaseDocument } from "./_components/lease-tab";
import CommunicationsTab from "./_components/communications-tab";
import type { CommunicationAttachment } from "./_components/communications-tab";
import TimelineTab from "./_components/timeline-tab";
import ArchiveButton from "./_components/archive-button";
import InviteLink from "./_components/invite-link";
import ReminderButton from "./_components/reminder-button";
import { IconDownload, IconUsers } from "@/app/_components/icons";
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
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const scoped = dalFor(session);

  // Each DAL call is one HTTPS round trip to the database (the timeline is
  // five), so a tab fetches only what it renders. Always needed: the customer,
  // the obligations (header balance + Pagos tab) and the two lists whose
  // lengths feed the count badges on the tab strip.
  const needsDocuments =
    tab === "recibos" || tab === "contrato" || tab === "comunicaciones";
  const [tenant, payments, bills, communications, billTypes, leases, tenantDocuments, timeline, liveGroups] =
    await Promise.all([
      scoped.tenants.get(id),
      // Every obligation, not just the monthly ones: a fixed-term plan's rows
      // carry null period columns and `forTenant` filters them out. The
      // month-keyed map below simply skips rows without a period.
      scoped.payments.allForTenant(id),
      scoped.bills.forTenant(id),
      scoped.communications.forTenant(id),
      tab === "recibos" ? scoped.billTypes.list() : [],
      tab === "contrato" ? scoped.leases.forTenant(id) : [],
      // Metadata only — the DAL projects away the bytea column.
      needsDocuments ? scoped.documents.forTenant(id) : [],
      tab === "cronologia" ? scoped.timeline(id) : [],
      // For the group badge in the header. In parallel with the rest, so it
      // adds a query but no waiting; archived groups are absent, so a stale
      // group id simply shows no badge.
      scoped.groups.list(),
    ]);
  const LEASE_CATEGORIES = new Set([
    "lease", "amendment", "inventory", "move_in_inspection", "move_out_inspection",
  ]);
  const leaseDocuments: LeaseDocument[] = tenantDocuments
    .filter((d) => LEASE_CATEGORIES.has(d.category))
    .map(({ id, category, filename, mimeType }) => ({ id, category, filename, mimeType }));

  const documentsByCommunication: Record<string, CommunicationAttachment[]> = {};
  for (const d of tenantDocuments) {
    if (d.relatedType !== "communicationLog" || !d.relatedId) continue;
    (documentsByCommunication[d.relatedId] ??= []).push({
      id: d.id,
      filename: d.filename,
      mimeType: d.mimeType,
    });
  }
  const documentsById = new Map(tenantDocuments.map((d) => [d.id, d]));

  if (!tenant) notFound();
  const group = liveGroups.find((g) => g.id === tenant.groupId) ?? null;

  const paymentMap = new Map<string, RentPayment>();
  for (const p of payments) {
    if (p.periodYear === null || p.periodMonth === null) continue;
    paymentMap.set(`${p.periodYear}-${p.periodMonth}`, p);
  }

  const periods = allPeriodsFrom(tenant.rentSince);

  /**
   * What the customer still owes.
   *
   * A fixed-term plan already has every obligation on disk, so the balance is
   * simply the unsettled ones — walking calendar months instead would count a
   * weekly plan's month as a single payment and report a fraction of the real
   * figure. Perpetual rent keeps the month walk, because its obligations are
   * materialised lazily and a month with no row still represents money owed.
   */
  const outstandingCentavos = tenant.paymentCount
    ? payments.reduce(
        (sum, p) =>
          p.paidAt
            ? sum
            : sum + p.expectedAmountCentavos - (p.paidAmountCentavos ?? 0),
        0
      )
    : periods.reduce((sum, { year, month }) => {
        const p = paymentMap.get(`${year}-${month}`);
        if (p?.paidAt) return sum;
        return sum + (p?.expectedAmountCentavos ?? tenant.rentAmountCentavos);
      }, 0);

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Profile header.
          The avatar used to be centred on its own row above a 3xl name and a
          wrapped bank of five buttons, which cost the entire first viewport on
          a phone before a single figure appeared. Identity and money now share
          the fold; the actions sit under them. */}
      <div className="app-card p-4 sm:p-6 flex flex-row sm:gap-6 gap-4">
        <div className="relative w-16 h-16 sm:w-24 sm:h-24 rounded-full overflow-hidden bg-muted flex-shrink-0 border border-card-border self-start">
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
            <div className="w-full h-full flex items-center justify-center text-2xl sm:text-3xl font-bold text-muted-foreground">
              {tenant.name.charAt(0).toUpperCase()}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-4">
          <div>
            <h1 className="app-title text-2xl sm:text-3xl text-foreground">{tenant.name}</h1>
            <p className="text-sm text-muted-foreground">{tenant.address}</p>
            {group && (
              <Link
                href={`/groups/${group.id}`}
                className="mt-1 -ml-1 px-1 mr-3 inline-flex items-center gap-1.5 rounded-lg text-sm text-primary hover:underline"
              >
                <IconUsers className="h-4 w-4" />
                <span className="sr-only">Grupo: </span>
                {group.name}
              </Link>
            )}
            {tenant.phone && (
              <a
                href={`tel:${tenant.phone}`}
                // inline-flex + items-center, because the 44px touch floor
                // gives this link a box taller than its text: as inline-block
                // the digits sat at the top of it and the empty remainder read
                // as a layout gap.
                className="mt-1 -ml-1 px-1 inline-flex items-center rounded-lg text-sm text-primary hover:underline tnum"
              >
                {formatPhone(tenant.phone)}
              </a>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            {/* `copy.amountLabel`, not a hard-coded "Renta mensual": a car
                dealership's figure is a "Pago", and the literal string was
                telling a dealer their financing instalment was rent. */}
            <Stat label={copy.amountLabel} value={formatMXN(tenant.rentAmountCentavos)} />
            <Stat
              label={copy.tenureLabel}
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
              label={copy.plan.balanceLabel}
              value={formatMXN(outstandingCentavos)}
              highlight={outstandingCentavos > 0}
            />
          </div>
        </div>
      </div>

      {/* Actions. Below the identity and the figures, because on a phone those
          are what the operator opened the screen to read. */}
      <div className="flex items-center gap-2 flex-wrap -mt-4">
        <ReminderButton tenantId={id} hasPhone={!!tenant.phone} />
        <a
          href={`/tenants/${id}/export`}
          className="inline-flex items-center gap-1.5 text-sm border border-card-border rounded-lg px-3 py-2 text-foreground hover:bg-muted transition-colors"
        >
          <IconDownload className="h-4 w-4" />
          Expediente
        </a>
        <a
          href={`/tenants/${id}/export-csv`}
          className="inline-flex items-center gap-1.5 text-sm border border-card-border rounded-lg px-3 py-2 text-foreground hover:bg-muted transition-colors"
        >
          <IconDownload className="h-4 w-4" />
          CSV
        </a>
        <Link
          href={`/tenants/${id}/edit`}
          className="inline-flex items-center text-sm border border-card-border rounded-lg px-3 py-2 text-foreground hover:bg-muted transition-colors"
        >
          Editar
        </Link>
        <ArchiveButton
          tenantId={id}
          name={tenant.name}
          customerPlural={copy.customerPlural}
          hasActiveLink={Boolean(tenant.inviteToken) && !tenant.inviteRevokedAt}
          groupName={group?.name ?? null}
        />
      </div>

      {/* Invite link */}
      <InviteLink
        tenantId={id}
        currentToken={tenant.inviteToken ?? null}
        revokedAt={tenant.inviteRevokedAt ? new Date(tenant.inviteRevokedAt) : null}
        copy={copy}
      />

      {/* Tabs */}
      <div>
        <div id="tenant-tabstrip" className="app-tabs -mx-4 px-4 sm:mx-0 sm:px-0 mb-6">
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

        {/* Five tabs do not fit on a phone, so the strip scrolls — and landing
            on ?tab=cronologia put the active tab entirely off-screen, leaving
            no indication of where you were. Centring it costs one synchronous
            inline script (the same technique as public-scripts.tsx): it runs
            during parse, before first paint, sets scrollLeft only, and touches
            no attribute React will later compare. A client component for this
            would ship a bundle to every customer detail page. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              `(function(){try{var s=document.getElementById("tenant-tabstrip");` +
              `if(!s)return;var a=s.querySelector('[aria-current="page"]');if(!a)return;` +
              `s.scrollLeft=Math.max(0,a.offsetLeft-(s.clientWidth-a.offsetWidth)/2);}catch(e){}})();`,
          }}
        />

        {/* A fixed-term plan gets the installment list: a month grid cannot
            hold the two-to-five obligations a weekly plan puts in one month.
            Perpetual rent keeps the calendar, which suits it better. */}
        {tab === "pagos" && tenant.paymentCount ? (
          <InstallmentList tenant={tenant} payments={payments} />
        ) : tab === "pagos" ? (
          <Suspense fallback={<div className="text-sm text-muted-foreground">Cargando…</div>}>
            <PaymentCalendar
              tenantId={id}
              tenant={tenant}
              periods={periods}
              paymentMap={Object.fromEntries(paymentMap)}
            />
          </Suspense>
        ) : null}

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
      <p className={`text-sm font-semibold tnum ${highlight ? "text-destructive" : "text-foreground"}`}>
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
      className="app-tab"
      aria-current={active ? "page" : undefined}
    >
      {children}
    </Link>
  );
}
