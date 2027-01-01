import type { Tenant } from "@/lib/db/schema";
import type { Account, Obligation } from "@/lib/ledger";
import {
  differenceInCalendarDays,
  formatES,
  formatMXN,
  parseISO,
} from "@/lib/dates";

export type QueueInput = {
  tenant: Tenant;
  account: Account;
  lastReminderAt: Date | null;
  groupName: string | null;
};
export type QueueRow = QueueInput & {
  owedCentavos: number;
  oldest: Obligation;
  count: number;
  daysLate: number;
  todayCentavos: number;
};
export type Queue = {
  overdue: QueueRow[];
  today: QueueRow[];
  week: QueueRow[];
  later: QueueRow[];
  settled: number;
};
export type PayInfo = {
  bank: string | null;
  holder: string | null;
  clabe: string | null;
  note: string | null;
};

const CLABE_WEIGHTS = [3, 7, 1];

function dateES(dateStr: string): string {
  return formatES(parseISO(dateStr), "d 'de' MMMM");
}

function byName(a: QueueInput, b: QueueInput): number {
  return a.tenant.name.localeCompare(b.tenant.name, "es");
}

function byOldestDue(a: QueueRow, b: QueueRow): number {
  if (a.oldest.dueDate < b.oldest.dueDate) return -1;
  if (a.oldest.dueDate > b.oldest.dueDate) return 1;
  return byName(a, b);
}

function rowFor(
  item: QueueInput,
  oldest: Obligation,
  owedCentavos: number,
  count: number,
  today: string,
  todayCentavos: number
): QueueRow {
  const daysLate = Math.max(
    differenceInCalendarDays(parseISO(today), parseISO(oldest.dueDate)),
    0
  );
  return { ...item, owedCentavos, oldest, count, daysLate, todayCentavos };
}

export function buildQueue(items: readonly QueueInput[], today: string): Queue {
  const queue: Queue = { overdue: [], today: [], week: [], later: [], settled: 0 };

  for (const item of items) {
    const { account } = item;
    const next = account.next;
    if (next === null) {
      queue.settled += 1;
      continue;
    }
    const unsettled = account.obligations.filter((o) => o.paidAt === null);

    if (account.overdue.length > 0) {
      queue.overdue.push(
        rowFor(
          item,
          account.overdue[0],
          account.overdueCentavos,
          account.overdue.length,
          today,
          account.dueTodayCentavos
        )
      );
    } else if (account.dueTodayCentavos > 0) {
      const count = unsettled.filter((o) => o.dueDate === today).length;
      queue.today.push(rowFor(item, next, account.dueTodayCentavos, count, today, 0));
    } else if (account.daysUntilNext !== null && account.daysUntilNext >= 1 && account.daysUntilNext <= 7) {
      queue.week.push(rowFor(item, next, next.owedCentavos, 1, today, 0));
    } else {
      queue.later.push(rowFor(item, next, next.owedCentavos, 1, today, 0));
    }
  }

  queue.overdue.sort(
    (a, b) =>
      b.daysLate - a.daysLate || b.owedCentavos - a.owedCentavos || byName(a, b)
  );
  queue.today.sort(byOldestDue);
  queue.week.sort(byOldestDue);
  queue.later.sort(byOldestDue);
  return queue;
}

export function reminderText(p: {
  name: string;
  businessName: string;
  account: Account;
  today: string;
  portalUrl: string | null;
  pay: PayInfo | null;
  lateFeeCentavos: number;
}): string {
  const { account, today, portalUrl, pay } = p;
  const first = p.name.trim().split(/\s+/)[0];

  const dueByToday = account.obligations.filter(
    (o) => o.paidAt === null && o.dueDate <= today
  );
  const n = dueByToday.length;
  const total = dueByToday.reduce((sum, o) => sum + o.owedCentavos, 0);

  let sentence: string;
  if (account.overdue.length > 0 && n === 1) {
    sentence = `Tienes pendiente un pago de ${formatMXN(total)} que venció el ${dateES(account.overdue[0].dueDate)}.`;
  } else if (account.overdue.length > 0) {
    sentence = `Tienes ${n} pagos pendientes por ${formatMXN(total)}; el más antiguo venció el ${dateES(account.overdue[0].dueDate)}.`;
  } else if (account.dueTodayCentavos > 0) {
    sentence = `Hoy vence tu pago de ${formatMXN(total)}.`;
  } else if (account.next !== null) {
    sentence = `Tu próximo pago de ${formatMXN(account.next.owedCentavos)} vence el ${dateES(account.next.dueDate)}.`;
  } else {
    sentence = "Tu cuenta está al corriente. ¡Gracias!";
  }
  if (account.overdue.length > 0 && p.lateFeeCentavos > 0) {
    sentence += ` Con el recargo por atraso son ${formatMXN(total + p.lateFeeCentavos)}.`;
  }

  const lines: string[] = [`Hola ${first}, te escribo de ${p.businessName}. ${sentence}`];

  const owing = account.obligations.some((o) => o.owedCentavos > 0);
  if (
    owing &&
    pay !== null &&
    (pay.bank !== null || pay.holder !== null || pay.clabe !== null || pay.note !== null)
  ) {
    lines.push("", "Puedes pagar así:");
    if (pay.bank !== null) lines.push(`Banco: ${pay.bank}`);
    if (pay.holder !== null) lines.push(`A nombre de: ${pay.holder}`);
    if (pay.clabe !== null) lines.push(`CLABE: ${pay.clabe}`);
    if (pay.note !== null) lines.push(pay.note);
  }

  if (portalUrl !== null) {
    lines.push("", `Aquí ves tu cuenta: ${portalUrl}`);
  }

  return lines.join("\n");
}

export function isValidClabe(clabe: string): boolean {
  if (!/^\d{18}$/.test(clabe)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const weight = CLABE_WEIGHTS[i % 3];
    sum += (Number(clabe[i]) * weight) % 10;
  }
  const control = (10 - (sum % 10)) % 10;
  return control === Number(clabe[17]);
}

export function whatsappUrl(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, "");
  const full = digits.length === 10 ? `52${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}
