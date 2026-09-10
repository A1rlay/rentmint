import {
  DataRow,
  ScheduleLegend,
  ScheduleStrip,
  RENT_CELLS,
  CAR_CELLS,
  PROPERTY_CELLS,
  type CellState,
} from "@/app/_components/marketing/ledger";
import { IconBuilding, IconCar, IconHome } from "@/app/_components/marketing/ui";
import type { TabItem } from "@/app/_components/marketing/tabs";

/**
 * Three real payment plans, drawn at the same scale.
 *
 * The point of this section is comparative: the plans are the *same product*
 * and obviously not the same commitment, and a reader sees that in one glance
 * because a 12-cell strip and a 120-cell strip sit in the same box. Saying it
 * in a bullet list would not land.
 *
 * The arithmetic is consistent on purpose — enganche + n × pago = precio, and
 * saldo = plan − pagado — because a prospect who checks and finds it wrong
 * learns something true about how carefully we keep records.
 */

type Panel = {
  id: string;
  label: string;
  icon: React.ReactNode;
  who: string;
  subject: string;
  contractTitle: string;
  rows: ReadonlyArray<{ label: string; value: string }>;
  note: string;
  cells: readonly CellState[];
  columns: number;
  scheduleTitle: string;
  scheduleLabel: string;
  scheduleCaption: string;
};

export const PANELS: readonly Panel[] = [
  {
    id: "rentas",
    label: "Rentas",
    icon: <IconHome className="h-4 w-4" />,
    who: "Hortensia Reyes",
    subject: "Depto 3B, Col. Juárez",
    contractTitle: "Arrendamiento",
    rows: [
      { label: "Renta mensual", value: "$5,300.00" },
      { label: "Día de cobro", value: "5 de cada mes" },
      { label: "Mora", value: "10% después del día 8" },
      { label: "Cliente desde", value: "ene 2024" },
    ],
    note: "Sin fecha de término: el calendario sigue generándose mes con mes hasta que tú lo cierres.",
    cells: RENT_CELLS,
    columns: 12,
    scheduleTitle: "12 meses del año en curso",
    scheduleLabel:
      "Calendario de 12 meses: 9 pagados, uno de ellos con atraso, octubre es el siguiente y quedan 2 pendientes.",
    scheduleCaption: "Cobrado en 2026 $47,700.00 de $63,600.00",
  },
  {
    id: "autos",
    label: "Autos a crédito",
    icon: <IconCar className="h-4 w-4" />,
    who: "Luis Ángel Trujillo",
    subject: "Nissan Versa 2022",
    contractTitle: "Financiamiento propio",
    rows: [
      { label: "Enganche", value: "$45,000.00" },
      { label: "Plan", value: "48 quincenas de $3,150.00" },
      { label: "Saldo", value: "$91,350.00" },
      { label: "Contrato", value: "12 mar 2025" },
    ],
    note: "Cadencia quincenal: RentMind genera las 48 fechas desde el día uno y va restando el saldo.",
    cells: CAR_CELLS,
    columns: 16,
    scheduleTitle: "48 quincenas del contrato",
    scheduleLabel:
      "Plan de 48 quincenas: 19 pagadas, dos de ellas con atraso, la 20 es la siguiente y quedan 28 pendientes.",
    scheduleCaption: "Pagadas 19 de 48 · faltan $91,350.00",
  },
  {
    id: "inmuebles",
    label: "Inmuebles a plazos",
    icon: <IconBuilding className="h-4 w-4" />,
    who: "Familia Ocampo",
    subject: "Lote 14, Fracc. Los Encinos",
    contractTitle: "Venta a plazos",
    rows: [
      { label: "Precio", value: "$1,850,000.00" },
      { label: "Enganche", value: "$314,000.00" },
      { label: "Plan", value: "120 mensualidades de $12,800.00" },
      { label: "Saldo", value: "$934,400.00" },
    ],
    note: "Diez años de mensualidades caben en una sola vista, sin una hoja de cálculo que mantener.",
    cells: PROPERTY_CELLS,
    columns: 24,
    scheduleTitle: "120 mensualidades del contrato",
    scheduleLabel:
      "Plan de 120 mensualidades: 47 pagadas, tres de ellas con atraso, la 48 es la siguiente y quedan 72 pendientes.",
    scheduleCaption: "Pagadas 47 de 120 · faltan $934,400.00",
  },
];

export const VERTICAL_TABS: readonly TabItem[] = PANELS.map((p) => ({
  id: p.id,
  label: p.label,
  icon: p.icon,
}));

export function VerticalPanel({ panel }: { panel: Panel }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)]">
      <div className="mk-card p-5 sm:p-6">
        <p className="mk-eyebrow">{panel.contractTitle}</p>
        <p className="mk-h3 mt-2.5">{panel.who}</p>
        <p className="text-[0.875rem] text-fg-muted">{panel.subject}</p>
        <dl className="mt-4">
          {panel.rows.map((row) => (
            <DataRow key={row.label} label={row.label} value={row.value} />
          ))}
        </dl>
        <p className="mk-fine mt-4 pt-4 border-t border-line">{panel.note}</p>
      </div>

      <div className="mk-card p-5 sm:p-6 flex flex-col">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="mk-h3">Plan de pagos</h3>
          <p className="mk-fine">{panel.scheduleTitle}</p>
        </div>

        <div className="mt-5 flex-1">
          <ScheduleStrip
            cells={panel.cells}
            columns={panel.columns}
            label={panel.scheduleLabel}
            replay
          />
        </div>

        <p className="mk-num mt-5 text-[0.9375rem] font-semibold">
          {panel.scheduleCaption}
        </p>
        <div className="mt-3 pt-3 border-t border-line">
          <ScheduleLegend />
        </div>
      </div>
    </div>
  );
}
