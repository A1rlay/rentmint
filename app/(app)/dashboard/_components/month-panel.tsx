import type { CSSProperties } from "react";
import type { Bar, BarState, MonthStrip } from "@/lib/month";
import { formatES, parseISO } from "@/lib/dates";
import { formatPesos, initials } from "@/lib/money";

type Props = {
  strip: MonthStrip;
  customer: string;
  customerPlural: string;
};

const KEY: { state: BarState; label: string }[] = [
  { state: "paid", label: "Cobrado" },
  { state: "claim", label: "Por confirmar" },
  { state: "today", label: "Hoy" },
  { state: "due", label: "Falta" },
  { state: "late", label: "Vencido" },
];

const LARGEST_SHARE = 80;
const SMALLEST_SHARE = 3;
const TIP_LIMIT = 5;

function dueLabel(dueDate: string): string {
  return formatES(parseISO(dueDate), "d MMM");
}

function stateText(state: BarState, dueDate: string): string {
  switch (state) {
    case "paid":
      return "Pagado";
    case "claim":
      return "Dice que ya pagó";
    case "today":
      return "Vence hoy";
    case "due":
      return `Vence el ${dueLabel(dueDate)}`;
    case "late":
      return `Venció el ${dueLabel(dueDate)}`;
  }
}

function cellLabel(bars: Bar[]): string {
  const people = bars.flatMap((b) => b.people);
  const names = new Set(people.map((p) => p.name));
  const [first] = people;
  if (names.size === 1 && first !== undefined) return initials(first.name);
  return String(names.size);
}

function cellTip(bars: Bar[]): string {
  const entries = bars.flatMap((b) =>
    b.people.map((person) => ({ state: b.state, person }))
  );
  const blocks = entries
    .slice(0, TIP_LIMIT)
    .map(
      ({ state, person }) =>
        `${person.name}\n${stateText(state, person.dueDate)} · ${formatPesos(person.centavos)}`
    );
  const rest = entries.length - TIP_LIMIT;
  if (rest > 0) blocks.push(`y ${rest} más`);
  return blocks.join("\n\n");
}

function heightOf(centavos: number, peak: number): number {
  if (peak === 0) return SMALLEST_SHARE;
  const share = Math.round((centavos / peak) * LARGEST_SHARE * 10) / 10;
  return Math.max(SMALLEST_SHARE, share);
}

function DayCell({
  bars,
  side,
  isToday,
  peak,
}: {
  bars: Bar[];
  side: "left" | "right" | null;
  isToday: boolean;
  peak: number;
}) {
  const total = bars.length;
  return (
    <div
      className="rm-day"
      data-today={isToday ? "" : undefined}
      data-tip={total > 0 ? cellTip(bars) : undefined}
      data-tip-side={total > 0 && side !== null ? side : undefined}
    >
      {total > 0 && <span className="rm-day__who">{cellLabel(bars)}</span>}
      {bars.map((bar, i) => (
        <i
          key={i}
          className="rm-bar"
          data-s={bar.state === "due" ? "" : bar.state}
          style={{ height: `${heightOf(bar.centavos, peak)}%` }}
        />
      ))}
    </div>
  );
}

export default function MonthPanel({ strip, customer, customerPlural }: Props) {
  const monthName = formatES(new Date(strip.year, strip.month - 1, 1), "LLLL");
  const dayCount = strip.days.length;
  const plain = strip.before.length === 0;
  const none = strip.overdueCount === 0;
  const ratio =
    strip.expectedCentavos === 0 ? 0 : strip.collectedCentavos / strip.expectedCentavos;

  const dayTotals = strip.days.map((bars) => bars.reduce((t, b) => t + b.centavos, 0));
  const peak = Math.max(0, ...dayTotals, ...strip.before.map((b) => b.centavos));

  const drawn = new Set<BarState>(
    [...strip.before, ...strip.days.flat()].map((b) => b.state)
  );
  const axisDays = new Set([5, 10, 15, 20, 25, dayCount]);
  const gridStyle = { "--days": dayCount } as CSSProperties;

  return (
    <section className="rm-panel rm-month" aria-label={`Resumen de ${monthName}`}>
      <div className="rm-month__figs">
        <div>
          <p className="rm-muted">Cobrado de {monthName}</p>
          <strong className="rm-fig rm-fig--lead">{formatPesos(strip.collectedCentavos)}</strong>
          <div className="rm-progress">
            <i style={{ transform: `scaleX(${ratio})` }} />
          </div>
          <p className="rm-small rm-muted">
            de <span className="rm-money">{formatPesos(strip.expectedCentavos)}</span> que vencen en {monthName}
          </p>
        </div>
        <div>
          <p className="rm-muted">Vencido</p>
          <strong className={none ? "rm-fig" : "rm-fig rm-ink-danger"}>
            {formatPesos(strip.overdueCentavos)}
          </strong>
          <p className="rm-small rm-muted">
            {none
              ? "Nadie está atrasado"
              : `${strip.overduePeople} ${strip.overduePeople === 1 ? customer : customerPlural}, ${strip.overdueCount} ${strip.overdueCount === 1 ? "pago" : "pagos"}`}
          </p>
        </div>
      </div>
      <div className="rm-strip">
        <div
          className="rm-strip__plot"
          role="img"
          aria-label={`Pagos de ${monthName} por día. ${strip.overdueCount} vencidos.`}
          data-plain={plain ? "" : undefined}
          style={gridStyle}
        >
          {!plain &&
            [0, 1, 2, 3].map((i) => {
              const bar = strip.before[i];
              return (
                <DayCell
                  key={`before-${i}`}
                  bars={bar ? [bar] : []}
                  side="left"
                  isToday={false}
                  peak={peak}
                />
              );
            })}
          {!plain && <span />}
          {strip.days.map((bars, i) => {
            const day = i + 1;
            const side = day <= 8 ? "left" : day >= 24 ? "right" : null;
            return (
              <DayCell
                key={day}
                bars={bars}
                side={side}
                isToday={day === strip.today}
                peak={peak}
              />
            );
          })}
        </div>
        <div
          className="rm-strip__axis"
          aria-hidden="true"
          data-plain={plain ? "" : undefined}
          style={gridStyle}
        >
          {!plain && (
            <span className="rm-strip__before">
              Antes<span className="rm-strip__long">{"\u00a0"}de {monthName}</span>
            </span>
          )}
          {!plain && <span />}
          {strip.days.map((_, i) => {
            const day = i + 1;
            let label = "";
            if (day === strip.today) label = "Hoy";
            else if (axisDays.has(day) && Math.abs(day - strip.today) > 1) label = String(day);
            return <span key={day}>{label}</span>;
          })}
        </div>
        <ul className="rm-key">
          {KEY.filter((k) => drawn.has(k.state)).map((k) => (
            <li key={k.state}>
              <i className="rm-bar" data-s={k.state === "due" ? "" : k.state} />
              {k.label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
