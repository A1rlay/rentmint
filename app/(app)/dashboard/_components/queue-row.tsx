import Link from "next/link";
import RemindButton from "@/app/(app)/_components/remind-button";
import PayButton from "@/app/(app)/_components/pay-button";
import { obligationName } from "@/lib/ledger";
import type { QueueRow } from "@/lib/queue";
import { payTarget } from "@/lib/pay-target";
import { differenceInCalendarDays, formatES, formatInAppTZ, parseISO } from "@/lib/dates";
import { formatPesos, initials } from "@/lib/money";

type Props = {
  row: QueueRow;
  today: string;
  kind: "overdue" | "today" | "upcoming";
};

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function daysAgoLabel(days: number): string {
  return days === 1 ? "ayer" : `hace ${days} días`;
}

/** What the last reminder says, read on the day of `today`. */
function reminderNote(lastReminderAt: Date | null, today: string): string {
  if (lastReminderAt === null) return "Sin recordatorio todavía";
  const day = formatInAppTZ(lastReminderAt, "yyyy-MM-dd");
  const ago = differenceInCalendarDays(parseISO(today), parseISO(day));
  if (ago === 0) return "Le recordaste hoy";
  if (ago === 1) return "Le recordaste ayer";
  return `Le recordaste el ${formatInAppTZ(lastReminderAt, "d MMM")}`;
}

export default function QueueRowItem({ row, today, kind }: Props) {
  const target = payTarget(row.tenant, row.account, today);
  const name = row.tenant.name;
  const sub = row.tenant.address ?? row.groupName;
  const label = obligationName(row.oldest, target.paymentCount);

  let reason: string;
  let note: string;
  let ink: string | undefined;

  if (kind === "overdue") {
    ink = "rm-ink-danger";
    note = reminderNote(row.lastReminderAt, today);
    if (row.todayCentavos > 0) {
      note = `Hoy vence otro de ${formatPesos(row.todayCentavos)} · ${note}`;
    }
    reason =
      row.count > 1
        ? `${row.count} pagos · el más viejo venció ${daysAgoLabel(row.daysLate)}`
        : `${label} · venció ${daysAgoLabel(row.daysLate)}`;
  } else if (kind === "today") {
    ink = "rm-ink-warning";
    note = reminderNote(row.lastReminderAt, today);
    reason = `${label} · vence hoy`;
  } else {
    const days = differenceInCalendarDays(parseISO(row.oldest.dueDate), parseISO(today));
    reason = capitalize(formatES(parseISO(row.oldest.dueDate), "EEEE d 'de' MMMM"));
    note = `${days === 1 ? "Mañana" : `En ${days} días`} · ${label}`;
  }

  return (
    <article className="rm-row">
      <span className="rm-avatar" aria-hidden="true">
        {initials(name)}
      </span>
      <div>
        <h3 className="rm-row__name">
          <Link href={`/tenants/${row.tenant.id}`}>{name}</Link>
        </h3>
        {sub !== null && <span className="rm-row__sub">{sub}</span>}
      </div>
      <strong className="rm-row__amount rm-money">{formatPesos(row.owedCentavos)}</strong>
      <p className="rm-row__why">
        <b className={ink}>{reason}</b>
        <span className="rm-row__sub">{note}</span>
      </p>
      <div className="rm-row__acts">
        <RemindButton tenantId={row.tenant.id} hasPhone={target.hasPhone} variant="line" />
        <PayButton target={target} today={today} variant="tonal" />
      </div>
    </article>
  );
}
