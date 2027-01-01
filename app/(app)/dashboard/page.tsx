import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { addDays } from "date-fns";
import { fromZonedTime } from "date-fns-tz";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import { accountFor } from "@/lib/ledger";
import {
  TIMEZONE,
  differenceInCalendarDays,
  format,
  formatES,
  formatInAppTZ,
  parseISO,
  todayMX,
} from "@/lib/dates";
import { formatPesos, initials, methodLabel } from "@/lib/money";
import { monthStrip } from "@/lib/month";
import { buildQueue } from "@/lib/queue";
import { payTarget } from "@/lib/pay-target";
import { RmIcon } from "@/app/_components/icons";
import MonthPanel from "./_components/month-panel";
import QueueRowItem from "./_components/queue-row";
import ClaimCard from "./_components/claim-card";

export const metadata: Metadata = {
  title: "Cobranza · RentMind",
};

/** How far ahead the contracts panel looks. */
const CONTRACT_WINDOW_DAYS = 60;
/** The most recent collections the aside lists. */
const COLLECTED_SHOWN = 6;

type Tone = "info" | "danger" | "warning" | "success" | "neutral";

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function sumOwed(rows: readonly { owedCentavos: number }[]): string {
  return formatPesos(rows.reduce((total, r) => total + r.owedCentavos, 0));
}

function laterSummary(names: string[]): string {
  if (names.length <= 2) return names.join(" y ");
  const [first, second] = names;
  return `${first}, ${second} y ${names.length - 2} más`;
}

function endingText(endDate: string, days: number): string {
  const date = formatES(parseISO(endDate), "d 'de' MMMM");
  if (days === 1) return `${date}, mañana`;
  if (days > 0) return `${date}, en ${days} días`;
  if (days === 0) return "Termina hoy";
  return `Terminó el ${date}`;
}

function EmptyArt() {
  const heights = [30, 52, 40, 64, 46, 24, 38, 24, 32];
  return (
    <svg className="rm-empty__art" viewBox="0 0 220 72" aria-hidden="true">
      {heights.map((h, i) => (
        <rect
          key={i}
          x={i * 25}
          y={72 - h}
          width={17}
          height={h}
          rx={5}
          style={{ fill: i < 5 ? "var(--t-success-solid)" : "var(--expected)" }}
        />
      ))}
    </svg>
  );
}

function Group({
  heading,
  tone,
  sum,
  small = false,
  children,
}: {
  heading: string;
  tone: Tone;
  sum?: string;
  small?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="rm-group" data-tone={tone} data-size={small ? "sm" : undefined}>
      <div className="rm-group__head">
        <h2 className="rm-h2">{heading}</h2>
        {sum !== undefined && <span className="rm-group__sum">{sum}</span>}
      </div>
      {children}
    </section>
  );
}

export default async function CobranzaPage() {
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const scoped = dalFor(session);
  const today = todayMX();
  const contractsUntil = format(addDays(parseISO(today), CONTRACT_WINDOW_DAYS), "yyyy-MM-dd");
  const monthStart = fromZonedTime(`${today.slice(0, 7)}-01T00:00:00`, TIMEZONE);

  const [tenants, paymentsByTenant, groups, lastReminders, reports, endings, received] =
    await Promise.all([
      scoped.tenants.list(),
      scoped.payments.forActiveTenants(),
      scoped.groups.list(),
      scoped.reminders.lastByTenant(),
      scoped.paymentReports.pending(),
      scoped.leases.endingBy(contractsUntil),
      scoped.payments.receivedSince(monthStart),
    ]);

  const head = (
    <header className="rm-head">
      <div>
        <h1 className="rm-h1">Cobranza</h1>
        <p className="rm-muted">
          {capitalize(formatES(parseISO(today), "EEEE d 'de' MMMM"))}
        </p>
      </div>
      <div className="rm-head__actions">
        <Link className="rm-btn rm-btn--line" href="/tenants/new">
          <RmIcon name="nuevo" />
          {copy.addCustomer}
        </Link>
      </div>
    </header>
  );

  if (tenants.length === 0) {
    return (
      <>
        {head}
        <div className="rm-panel rm-empty">
          <EmptyArt />
          <h2 className="rm-h2">{copy.emptyTitle}</h2>
          <p className="rm-muted">{copy.emptyHint}</p>
          <Link className="rm-btn rm-btn--primary" href="/tenants/new">
            {copy.addCustomer}
          </Link>
        </div>
      </>
    );
  }

  const groupNameById = new Map(groups.map((g): [string, string] => [g.id, g.name]));
  const pendingTenantIds = new Set(reports.map((r) => r.tenantId));
  const customers = tenants.map((tenant) => ({
    tenant,
    account: accountFor(tenant, paymentsByTenant.get(tenant.id) ?? [], today),
  }));

  const strip = monthStrip(
    customers.map(({ tenant, account }) => ({
      tenantId: tenant.id,
      name: tenant.name,
      account,
      claimed: pendingTenantIds.has(tenant.id),
    })),
    today
  );

  const queue = buildQueue(
    customers.map(({ tenant, account }) => ({
      tenant,
      account,
      lastReminderAt: lastReminders.get(tenant.id) ?? null,
      groupName:
        tenant.groupId === null ? null : (groupNameById.get(tenant.groupId) ?? null),
    })),
    today
  );

  const claims = reports.flatMap((report) => {
    const customer = customers.find(({ tenant }) => tenant.id === report.tenantId);
    if (customer === undefined) return [];
    return [
      {
        report,
        target: payTarget(customer.tenant, customer.account, today),
      },
    ];
  });

  const nothingToCollectToday =
    claims.length === 0 && queue.overdue.length === 0 && queue.today.length === 0;
  const nextRow = queue.week[0] ?? queue.later[0];
  const nextText =
    nextRow === undefined
      ? "No hay pagos pendientes."
      : `El siguiente es ${nextRow.tenant.name}, el ${formatES(parseISO(nextRow.oldest.dueDate), "EEEE d 'de' MMMM")}.`;

  const sequence = (
    <div className="rm-seq">
      {claims.length > 0 && (
        <Group heading="Por confirmar" tone="info" sum={String(claims.length)}>
          {claims.map(({ report, target }) => (
            <ClaimCard key={report.id} report={report} target={target} today={today} />
          ))}
        </Group>
      )}
      {nothingToCollectToday && (
        <Group heading="Hoy" tone="success">
          <div className="rm-panel rm-empty">
            <EmptyArt />
            <h2 className="rm-h2">Nadie te debe hoy</h2>
            <p className="rm-muted">{nextText}</p>
          </div>
        </Group>
      )}
      {queue.overdue.length > 0 && (
        <Group heading="Vencidos" tone="danger" sum={sumOwed(queue.overdue)}>
          <div className="rm-panel">
            {queue.overdue.map((row) => (
              <QueueRowItem key={row.tenant.id} row={row} today={today} kind="overdue" />
            ))}
          </div>
        </Group>
      )}
      {queue.today.length > 0 && (
        <Group heading="Hoy" tone="warning" sum={sumOwed(queue.today)}>
          <div className="rm-panel">
            {queue.today.map((row) => (
              <QueueRowItem key={row.tenant.id} row={row} today={today} kind="today" />
            ))}
          </div>
        </Group>
      )}
      {queue.week.length > 0 && (
        <Group heading="Próximos 7 días" tone="neutral" sum={sumOwed(queue.week)} small>
          <div className="rm-panel">
            {queue.week.map((row) => (
              <QueueRowItem key={row.tenant.id} row={row} today={today} kind="upcoming" />
            ))}
          </div>
        </Group>
      )}
      {queue.later.length > 0 && (
        <Group heading="Más adelante" tone="neutral" sum={sumOwed(queue.later)} small>
          <details className="rm-panel rm-more">
            <summary>
              {laterSummary(queue.later.map((row) => row.tenant.name))}
              <RmIcon name="abajo" />
            </summary>
            {queue.later.map((row) => (
              <QueueRowItem key={row.tenant.id} row={row} today={today} kind="upcoming" />
            ))}
          </details>
        </Group>
      )}
    </div>
  );

  const endingRows = endings
    .map((e) => ({
      ...e,
      days: differenceInCalendarDays(parseISO(e.endDate), parseISO(today)),
    }))
    .sort((a, b) => (a.endDate < b.endDate ? -1 : a.endDate > b.endDate ? 1 : 0));

  const receivedTotal = received.reduce((total, r) => total + r.amountCentavos, 0);
  const monthName = formatES(parseISO(today), "LLLL");

  const asideCount = (endingRows.length > 0 ? 1 : 0) + (received.length > 0 ? 1 : 0);

  return (
    <>
      {head}
      <MonthPanel
        strip={strip}
        customer={copy.customer}
        customerPlural={copy.customerPlural}
      />
      <div
        className="rm-work"
        style={asideCount === 0 ? { gridTemplateColumns: "minmax(0, 1fr)" } : undefined}
      >
        {sequence}
        {asideCount > 0 && (
          <div className="rm-aside">
            {endingRows.length > 0 && (
              <section className="rm-panel rm-panel--pad">
                <div className="rm-panel__head">
                  <h2 className="rm-h2">Contratos por terminar</h2>
                  <span className="rm-small rm-muted">{CONTRACT_WINDOW_DAYS} días</span>
                </div>
                {endingRows.map((e) => (
                  <div className="rm-note" key={e.leaseId}>
                    <span className="rm-avatar" aria-hidden="true">
                      {initials(e.tenantName)}
                    </span>
                    <div>
                      <Link
                        href={`/tenants/${e.tenantId}?tab=contrato`}
                        className="rm-row__name"
                      >
                        {e.tenantName}
                      </Link>
                      <span className={e.days < 0 ? "rm-small rm-ink-danger" : "rm-small rm-muted"}>
                        {endingText(e.endDate, e.days)}
                      </span>
                    </div>
                    <Link
                      href={`/tenants/${e.tenantId}?tab=contrato`}
                      className="rm-btn rm-btn--quiet"
                    >
                      Renovar
                    </Link>
                  </div>
                ))}
              </section>
            )}
            {received.length > 0 && (
              <section className="rm-panel rm-panel--pad">
                <div className="rm-panel__head">
                  <h2 className="rm-h2">Recibido en {monthName}</h2>
                  <b className="rm-money rm-ink-success">{formatPesos(receivedTotal)}</b>
                </div>
                {received.slice(0, COLLECTED_SHOWN).map((r) => {
                  const parts = [
                    formatInAppTZ(r.receivedAt, "d MMM"),
                    methodLabel(r.method),
                    r.settled ? null : "abono",
                  ];
                  return (
                    <div className="rm-note" key={r.id}>
                      <span className="rm-avatar" aria-hidden="true">
                        {initials(r.tenantName)}
                      </span>
                      <div>
                        <Link href={`/tenants/${r.tenantId}`} className="rm-row__name">
                          {r.tenantName}
                        </Link>
                        <span className="rm-small rm-muted">
                          {parts.filter((part): part is string => part !== null).join(" · ")}
                        </span>
                      </div>
                      <span className="ml-auto grid justify-items-end">
                        <b className="rm-money">{formatPesos(r.amountCentavos)}</b>
                        {r.settled && (
                          <a
                            className="rm-link"
                            href={`/recibo/${r.paymentId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Recibo
                          </a>
                        )}
                      </span>
                    </div>
                  );
                })}
              </section>
            )}
          </div>
        )}
      </div>
    </>
  );
}
