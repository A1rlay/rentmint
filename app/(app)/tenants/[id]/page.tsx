import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import type { ReactNode } from "react";
import { requireApprovedSession } from "@/lib/session";
import { appUrl } from "@/lib/app-url";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import PayButton from "@/app/(app)/_components/pay-button";
import RemindButton from "@/app/(app)/_components/remind-button";
import PaymentPlan from "./_components/payment-plan";
import CustomerMenu from "./_components/customer-menu";
import InviteLink from "./_components/invite-link";
import RecibosTab from "./_components/recibos-tab";
import LeaseTab from "./_components/lease-tab";
import type { LeaseDocument } from "./_components/lease-tab";
import CommunicationsTab from "./_components/communications-tab";
import type { CommunicationAttachment } from "./_components/communications-tab";
import TimelineTab from "./_components/timeline-tab";
import { accountFor, obligationName } from "@/lib/ledger";
import type { Obligation } from "@/lib/ledger";
import { payTarget } from "@/lib/pay-target";
import { planView } from "@/lib/plan-rows";
import { initials, formatPesos } from "@/lib/money";
import {
  differenceInCalendarDays,
  formatES,
  formatPhone,
  parseISO,
  todayMX,
} from "@/lib/dates";
import { FREQUENCY_LABEL } from "@/lib/schedule";
import { rentNow } from "@/lib/rent-change";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
};

const TABS = ["pagos", "recibos", "contrato", "actividad"] as const;
type Tab = (typeof TABS)[number];

const TAB_LABELS: Record<Tab, string> = {
  pagos: "Pagos",
  recibos: "Servicios",
  contrato: "Contrato",
  actividad: "Actividad",
};

/** Old links keep working: the two former tabs now live under Actividad. */
function tabFrom(value: string): Tab {
  const alias = value === "comunicaciones" || value === "cronologia" ? "actividad" : value;
  return TABS.find((t) => t === alias) ?? "pagos";
}

/** How often the customer pays, as the amount line reads it. */
function cadence(frequency: string, rentSince: string): string {
  switch (frequency) {
    case "MENSUAL":
      return `cada mes, el día ${parseISO(rentSince).getDate()}`;
    case "SEMANAL":
      return "cada semana";
    case "QUINCENAL":
      return "cada quincena";
    case "CATORCENAL":
      return "cada 14 días";
    default:
      return FREQUENCY_LABEL.UNICO.label.toLowerCase();
  }
}

/** The line under "Debe ahora": what is due, and since when. */
function whyNow(overdue: Obligation[], hasToday: boolean, today: string): string {
  if (overdue.length > 0 && hasToday) {
    return overdue.length === 1
      ? "1 vencido y el de hoy"
      : `${overdue.length} vencidos y el de hoy`;
  }
  if (overdue.length > 0) {
    const days = differenceInCalendarDays(parseISO(today), parseISO(overdue[0].dueDate));
    const ago = days === 1 ? "venció ayer" : `venció hace ${days} días`;
    return overdue.length === 1
      ? `1 pago · ${ago}`
      : `${overdue.length} pagos · el más viejo ${ago}`;
  }
  if (hasToday) return "Vence hoy";
  return "Al corriente";
}

export default async function TenantDetailPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { tab: rawTab = "pagos" } = await searchParams;
  const tab = tabFrom(rawTab);
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const scoped = dalFor(session);

  // Each DAL call is one HTTPS round trip to the database, so a tab fetches
  // only what it renders. Always needed: the customer, every obligation (the
  // balance, the plan and the target of the pay sheet) and the group for the
  // header.
  const needsDocuments = tab === "recibos" || tab === "contrato" || tab === "actividad";
  const [tenant, payments, bills, communications, billTypes, leases, tenantDocuments, timeline, liveGroups] =
    await Promise.all([
      scoped.tenants.get(id),
      // Every obligation, not just the monthly ones: a fixed-term plan's rows
      // carry null period columns.
      scoped.payments.allForTenant(id),
      tab === "recibos" ? scoped.bills.forTenant(id) : [],
      tab === "actividad" ? scoped.communications.forTenant(id) : [],
      tab === "recibos" ? scoped.billTypes.list() : [],
      tab === "contrato" ? scoped.leases.forTenant(id) : [],
      // Metadata only — the DAL projects away the bytea column.
      needsDocuments ? scoped.documents.forTenant(id) : [],
      tab === "actividad" ? scoped.timeline(id) : [],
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

  const today = todayMX();
  const account = accountFor(tenant, payments, today);
  const target = payTarget(tenant, account, today);
  const plan = planView(account, today);

  const unsettled = account.obligations.filter((o) => o.paidAt === null);
  const hasToday = unsettled.some((o) => o.dueDate === today);
  const later = unsettled.filter((o) => o.dueDate > today);
  const nowCentavos = account.overdueCentavos + account.dueTodayCentavos;
  const paidCentavos = account.obligations.reduce((sum, o) => sum + o.paidCentavos, 0);

  const rent = rentNow(tenant, payments, today);
  const rentNextText = rent.next
    ? ` · ${formatPesos(rent.next.centavos)} desde el ${formatES(parseISO(rent.next.from), "d 'de' MMMM")}`
    : "";
  const amountLine = `${formatPesos(rent.centavos)} ${cadence(tenant.frequency, tenant.rentSince)}${rentNextText}`;
  const graceDays = tenant.lateFeeGraceDays ?? 0;
  const feeText =
    Number(tenant.lateFeePercent) > 0
      ? graceDays > 0
        ? `${String(Number(tenant.lateFeePercent))}%, ${graceDays} días de gracia`
        : `${String(Number(tenant.lateFeePercent))}% por atraso`
      : "Sin recargo";

  let laterBlock: ReactNode = null;
  if (tenant.paymentCount !== null) {
    const last = later[later.length - 1];
    laterBlock = (
      <div className="rm-owe__later">
        <p className="rm-muted">Después</p>
        {last ? (
          <>
            <strong className="rm-fig">{formatPesos(account.laterCentavos ?? 0)}</strong>
            <p className="rm-muted">
              {later.length === 1 ? "1 pago, el" : `${later.length} pagos, hasta el`}{" "}
              {formatES(parseISO(last.dueDate), "d 'de' MMMM 'de' yyyy")}
            </p>
          </>
        ) : (
          <>
            <strong className="rm-fig">{formatPesos(0)}</strong>
            <p className="rm-muted">No queda nada por pagar</p>
          </>
        )}
      </div>
    );
  } else if (later[0]) {
    const next = later[0];
    laterBlock = (
      <div className="rm-owe__later">
        <p className="rm-muted">Después</p>
        <strong className="rm-fig">{formatPesos(next.owedCentavos)}</strong>
        <p className="rm-muted">
          {obligationName(next, tenant.paymentCount)}, vence el{" "}
          {formatES(parseISO(next.dueDate), "d 'de' MMMM")}
        </p>
      </div>
    );
  }

  const bodies: Record<Tab, ReactNode> = {
    pagos: (
      <PaymentPlan
        view={plan}
        target={target}
        today={today}
        paymentCount={tenant.paymentCount}
        amountLine={amountLine}
      />
    ),
    recibos: (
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
    ),
    contrato: <LeaseTab tenantId={id} leases={leases} documents={leaseDocuments} />,
    actividad: (
      <div className="space-y-6">
        <section className="rm-panel rm-panel--pad">
          <h2 className="rm-h2 mb-4">Tus notas</h2>
          <CommunicationsTab
            tenantId={id}
            communications={communications}
            documentsByCommunication={documentsByCommunication}
          />
        </section>
        <section className="rm-panel rm-panel--pad">
          <h2 className="rm-h2 mb-4">Historial</h2>
          <TimelineTab entries={timeline} />
        </section>
      </div>
    ),
  };

  return (
    <div>
      <div className="rm-who">
        {tenant.photoDocumentId ? (
          <div className="relative size-16 flex-none overflow-hidden rounded-full">
            <Image
              src={`/api/documents/${tenant.photoDocumentId}`}
              alt={tenant.name}
              fill
              // unoptimized: /api/documents/[id] is session-gated; next/image's
              // internal fetch for local sources drops cookies, so the optimizer
              // 400s. See tenant-photo-input.tsx for the full explanation.
              unoptimized
              className="object-cover"
              sizes="4rem"
            />
          </div>
        ) : (
          <span className="rm-avatar rm-avatar--lg" aria-hidden="true">
            {initials(tenant.name)}
          </span>
        )}
        <div className="min-w-0">
          <h1 className="rm-h1">{tenant.name}</h1>
          <div className="rm-who__meta">
            {tenant.address ? <span>{tenant.address}</span> : null}
            {group ? (
              <Link href={`/groups/${group.id}`} className="rm-link">
                {group.name}
              </Link>
            ) : null}
            {tenant.phone ? (
              <a href={`tel:${tenant.phone}`} className="rm-link">
                {formatPhone(tenant.phone)}
              </a>
            ) : null}
          </div>
        </div>
      </div>

      <section className="rm-panel rm-owe" aria-label="Saldo">
        <div className="rm-owe__now">
          <p className="rm-muted">Debe ahora</p>
          <strong className={account.overdueCentavos > 0 ? "rm-fig rm-ink-danger" : "rm-fig"}>
            {formatPesos(nowCentavos)}
          </strong>
          <p>{whyNow(account.overdue, hasToday, today)}</p>
        </div>
        {laterBlock}
        <div className="rm-owe__acts">
          <PayButton target={target} today={today} variant="primary" />
          <RemindButton tenantId={id} hasPhone={target.hasPhone} />
          <CustomerMenu
            tenantId={id}
            name={tenant.name}
            customerPlural={copy.customerPlural}
            hasActiveLink={Boolean(tenant.inviteToken) && !tenant.inviteRevokedAt}
            groupName={group?.name ?? null}
          />
        </div>
      </section>

      <div className="rm-detail">
        <div>
          <nav className="rm-tabs" aria-label="Secciones">
            {TABS.map((t) => (
              <Link
                key={t}
                href={`/tenants/${id}?tab=${t}`}
                aria-current={tab === t ? "page" : undefined}
              >
                {TAB_LABELS[t]}
              </Link>
            ))}
          </nav>
          {bodies[tab]}
        </div>

        <div className="rm-aside">
          <InviteLink
            tenantId={id}
            currentToken={tenant.inviteToken ?? null}
            revokedAt={tenant.inviteRevokedAt ? new Date(tenant.inviteRevokedAt) : null}
            copy={copy}
            baseUrl={await appUrl()}
          />
          <section className="rm-panel rm-panel--pad">
            <h2 className="rm-h2 mb-4">Acuerdo</h2>
            <dl className="rm-kv">
              <div>
                <dt>{copy.amountLabel}</dt>
                <dd>{amountLine}</dd>
              </div>
              <div>
                <dt>Recargo</dt>
                <dd>{feeText}</dd>
              </div>
              <div>
                <dt>{copy.tenureLabel}</dt>
                <dd>{formatES(parseISO(tenant.rentSince), "d MMM yyyy")}</dd>
              </div>
              {tenant.paymentCount !== null && (
                <div>
                  <dt>Lleva pagado</dt>
                  <dd>{formatPesos(paidCentavos)}</dd>
                </div>
              )}
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
