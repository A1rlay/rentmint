import {
  IconBuilding,
  IconCar,
  IconCheck,
  IconHome,
  type CSSVars,
} from "@/app/_components/marketing/ui";

/**
 * The product, drawn in markup.
 *
 * Every "screenshot" on the public face is built here instead of captured.
 * public/marketing/*.png were stale — they still read "Tus Inquilinos" in the
 * old slate palette, contradicting both the current design system and the
 * locked vocabulary (cliente, not inquilino). A raster screenshot goes stale
 * the day after it is taken; this markup re-themes itself, stays sharp on any
 * display, scales down to 360px, and is readable by a screen reader.
 *
 * The figures below are illustrative but internally consistent — a reader who
 * does the arithmetic should not catch us lying.
 */

export type CellState = "paid" | "late" | "next" | "pending";

const TONE_FOR_CELL: Record<CellState, string> = {
  paid: "success",
  late: "caution",
  next: "brand",
  pending: "neutral",
};

/**
 * A payment plan, at a glance. The number of cells is the point: a 12-month
 * rent and a 120-payment property sale are the same product and visibly not
 * the same commitment.
 */
export function ScheduleStrip({
  cells,
  columns,
  label,
  replay = false,
  reveal = false,
}: {
  cells: readonly CellState[];
  columns: number;
  /** What the strip says out loud. Cells themselves are decorative. */
  label: string;
  /** Re-stamp the cells every time the strip is (re)shown — used by the tabs. */
  replay?: boolean;
  /** Stamp the cells when the strip scrolls into view. */
  reveal?: boolean;
}) {
  const style: CSSVars = {
    "--cols": columns,
    "--cell-gap": columns > 40 ? "3px" : "4px",
    "--cell-radius": columns > 40 ? "2px" : "4px",
  };

  return (
    <div
      className={`mk-sched${replay ? " mk-sched--replay" : ""}`}
      style={style}
      role="img"
      aria-label={label}
      {...(reveal ? { "data-reveal": "pending" as const } : {})}
    >
      {cells.map((state, i) => {
        const cellStyle: CSSVars = { "--i": i };
        return (
          <span
            key={i}
            aria-hidden="true"
            data-tone={TONE_FOR_CELL[state]}
            style={cellStyle}
            className={`mk-cell${state === "paid" || state === "late" ? " mk-cell--paid" : ""}${
              state === "next" ? " mk-cell--next" : ""
            }`}
          />
        );
      })}
    </div>
  );
}

export function Rail({ percent, label }: { percent: number; label: string }) {
  const clamped = Math.max(0, Math.min(100, percent));
  const style: CSSVars = { width: `${clamped}%` };
  return (
    <div className="mk-rail" role="img" aria-label={label}>
      {/* suppressHydrationWarning: public-scripts.tsx flips data-reveal to
          "in" before hydration so the bar is never seen mid-animation. The
          server/client attribute difference is intentional. */}
      <div
        className="mk-rail__fill"
        style={style}
        data-reveal="pending"
        suppressHydrationWarning
      />
    </div>
  );
}

type Vertical = "renta" | "auto" | "inmueble";

const VERTICAL_ICON = {
  renta: IconHome,
  auto: IconCar,
  inmueble: IconBuilding,
} as const;

const VERTICAL_TONE: Record<Vertical, string> = {
  renta: "info",
  auto: "brand",
  inmueble: "warning",
};

type LedgerRow = {
  name: string;
  vertical: Vertical;
  subject: string;
  amount: string;
  cadence: string;
  status: string;
  tone: "success" | "brand" | "caution";
  due: string;
};

const ROWS: readonly LedgerRow[] = [
  {
    name: "Hortensia Reyes",
    vertical: "renta",
    subject: "Renta · Depto 3B, Col. Juárez",
    amount: "$5,300.00",
    cadence: "mensual",
    status: "Al corriente",
    tone: "success",
    due: "Vence 5 sep",
  },
  {
    name: "Luis Ángel Trujillo",
    vertical: "auto",
    subject: "Crédito · Nissan Versa 2022",
    amount: "$3,150.00",
    cadence: "quincenal",
    status: "Pago 19 de 48",
    tone: "brand",
    due: "Vence 12 sep",
  },
  {
    name: "Familia Ocampo",
    vertical: "inmueble",
    subject: "Inmueble · Lote 14, Los Encinos",
    amount: "$12,800.00",
    cadence: "mensual",
    status: "3 días de atraso",
    tone: "caution",
    due: "Venció 1 sep",
  },
];

/**
 * The hero artefact: one portfolio, three kinds of customer, side by side.
 *
 * This is the argument the page has to make in the first screen — that a
 * landlord, a dealership and a real-estate company are all doing the same
 * thing — so it is made by showing rather than by a bullet list.
 */
export function CarteraCard() {
  return (
    <div className="mk-ledger mk-raised">
      <div className="mk-ledger__head">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className="grid place-items-center h-7 w-7 rounded-md bg-brand text-brand-on text-[0.7rem] font-bold"
          >
            AN
          </span>
          <div className="min-w-0">
            <p className="text-[0.8125rem] font-semibold truncate">Autos del Norte</p>
            <p className="text-[0.6875rem] text-fg-muted">24 clientes activos</p>
          </div>
        </div>
        <span className="mk-chip" data-tone="neutral">Septiembre 2026</span>
      </div>

      <div className="grid grid-cols-2 gap-3 px-[1.125rem] py-4 border-b border-line">
        <div>
          <p className="text-[0.6875rem] uppercase tracking-[0.09em] text-fg-muted font-semibold">
            Cobrado este mes
          </p>
          <p className="mk-num text-xl font-semibold mt-0.5">$612,300</p>
        </div>
        <div>
          <p className="text-[0.6875rem] uppercase tracking-[0.09em] text-fg-muted font-semibold">
            Por cobrar
          </p>
          <p className="mk-num text-xl font-semibold mt-0.5 text-fg-secondary">$184,500</p>
        </div>
        <div className="col-span-2">
          <Rail percent={77} label="77% de la cartera del mes ya cobrada" />
        </div>
      </div>

      <ul className="list-none">
        {ROWS.map((row) => {
          const Icon = VERTICAL_ICON[row.vertical];
          return (
            <li key={row.name} className="mk-ledger__row">
              <div className="flex items-center gap-3 min-w-0">
                <span className="mk-glyph" data-tone={VERTICAL_TONE[row.vertical]}>
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[0.8125rem] font-semibold truncate">{row.name}</p>
                  <p className="text-[0.6875rem] text-fg-muted truncate">{row.subject}</p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="mk-num text-[0.8125rem] font-semibold">
                  {row.amount}{" "}
                  <span className="font-normal text-fg-muted">{row.cadence}</span>
                </p>
                <p className="mt-1 flex items-center justify-end gap-2">
                  <span className="text-[0.6875rem] text-fg-muted">{row.due}</span>
                  <span className="mk-chip" data-tone={row.tone}>
                    <span className="mk-chip__dot" aria-hidden="true" />
                    {row.status}
                  </span>
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * The customer's side, offset and a degree off square — the one place the page
 * admits its metaphor is literally paper. Straightens under the cursor.
 */
export function PortalPeek() {
  return (
    <div className="mk-portal-card mk-card w-[15.5rem] p-4">
      <p className="mk-eyebrow">Liga del cliente</p>
      <p className="mt-2 text-[0.8125rem] font-semibold">Luis Ángel Trujillo</p>
      <p className="text-[0.6875rem] text-fg-muted">Nissan Versa 2022</p>
      <div className="mt-3 pt-3 border-t border-line">
        <p className="text-[0.6875rem] uppercase tracking-[0.09em] text-fg-muted font-semibold">
          Saldo
        </p>
        <p className="mk-num text-lg font-semibold">$91,350.00</p>
      </div>
      <div className="mt-3">
        <ScheduleStrip
          columns={16}
          cells={CAR_CELLS}
          label="19 de 48 quincenas pagadas"
        />
      </div>
      <p className="mt-2.5 text-[0.6875rem] text-fg-muted">
        Próximo pago{" "}
        <span className="mk-num font-semibold text-fg">12 sep · $3,150.00</span>
      </p>
    </div>
  );
}

/** 48 quincenas: 19 settled (two of them late), the 20th is next. */
export const CAR_CELLS: readonly CellState[] = Array.from({ length: 48 }, (_, i) => {
  if (i === 6 || i === 15) return "late";
  if (i < 19) return "paid";
  if (i === 19) return "next";
  return "pending";
});

/** 12 months of a rent: 9 collected, October is next. */
export const RENT_CELLS: readonly CellState[] = Array.from({ length: 12 }, (_, i) => {
  if (i === 4) return "late";
  if (i < 9) return "paid";
  if (i === 9) return "next";
  return "pending";
});

/** 120 mensualidades of a property sale: 47 settled, the 48th is next. */
export const PROPERTY_CELLS: readonly CellState[] = Array.from({ length: 120 }, (_, i) => {
  if (i === 11 || i === 30 || i === 41) return "late";
  if (i < 47) return "paid";
  if (i === 47) return "next";
  return "pending";
});

export function ScheduleLegend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 list-none text-[0.6875rem] text-fg-muted">
      {(
        [
          ["success", "Pagado"],
          ["caution", "Pagado con atraso"],
          ["brand", "Siguiente"],
          ["neutral", "Pendiente"],
        ] as const
      ).map(([tone, label]) => (
        <li key={label} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            data-tone={tone}
            className="h-2.5 w-2.5 rounded-[3px] border"
            style={{ backgroundColor: "var(--tone-solid)", borderColor: "var(--tone-solid)" }}
          />
          {label}
        </li>
      ))}
    </ul>
  );
}

export function DataRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5 border-b border-line last:border-b-0">
      <dt className="text-[0.8125rem] text-fg-muted">{label}</dt>
      <dd className="mk-num text-[0.875rem] font-semibold text-right">{value}</dd>
    </div>
  );
}

export function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span
        aria-hidden="true"
        className="mt-[0.2rem] grid place-items-center h-4 w-4 shrink-0 rounded-full bg-brand-tint text-brand-text"
      >
        <IconCheck className="h-2.5 w-2.5" />
      </span>
      <span className="text-[0.9375rem] text-fg-secondary">{children}</span>
    </li>
  );
}
