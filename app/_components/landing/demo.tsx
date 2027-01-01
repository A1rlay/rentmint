"use client";

import { useState } from "react";
import MonthPanel from "@/app/(app)/dashboard/_components/month-panel";
import { RmIcon } from "@/app/_components/icons";
import { EXAMPLE_TODAY, exampleItems } from "@/app/_components/landing/example-data";
import { monthStrip } from "@/lib/month";
import { formatPesos, initials } from "@/lib/money";

type Line = {
  name: string;
  subject: string;
  reason: string;
  note: string;
  tone: "danger" | "warning";
  due: "overdue" | "today";
};

const VENCIDOS: readonly Line[] = [
  {
    name: "Jorge Ramírez",
    subject: "Juárez 214, depto 2",
    reason: "2 meses · el más viejo venció hace 34 días",
    note: "Le recordaste el 29 dic",
    tone: "danger",
    due: "overdue",
  },
  {
    name: "Roberto Cantú",
    subject: "Juárez 214, depto 4",
    reason: "1 mes · venció hace 12 días",
    note: "Le recordaste el 22 dic",
    tone: "danger",
    due: "overdue",
  },
];

const HOY: Line = {
  name: "Ana Sofía Morales",
  subject: "Juárez 214, depto 3",
  reason: "Renta de enero · vence hoy",
  note: "Le recordaste ayer",
  tone: "warning",
  due: "today",
};

const BASE = exampleItems([]);

/** What the line owes before anyone settles anything, so a settled row keeps its amount. */
function owedAt(name: string, due: Line["due"]): number {
  const account = BASE.find((item) => item.name === name)?.account;
  if (account === undefined) return 0;
  return due === "overdue" ? account.overdueCentavos : account.dueTodayCentavos;
}

function firstName(name: string): string {
  const [first = name] = name.split(" ");
  return first;
}

type Note =
  | { kind: "start" }
  | { kind: "settled"; name: string }
  | { kind: "undone" }
  | { kind: "reminded" };

function noteText(note: Note): string {
  switch (note.kind) {
    case "start":
      return "Datos de ejemplo. Prueba “Registrar pago” y mira el mes.";
    case "settled":
      return `Registrado. ${firstName(note.name)} ya no aparece como pendiente.`;
    case "undone":
      return "Listo, lo deshicimos.";
    case "reminded":
      return "Abre WhatsApp con el mensaje escrito. Tú decides si lo envías.";
  }
}

function LineRow({
  line,
  settled,
  reminded,
  onRemind,
  onSettle,
  onUndo,
}: {
  line: Line;
  settled: boolean;
  reminded: boolean;
  onRemind: () => void;
  onSettle: () => void;
  onUndo: () => void;
}) {
  const amount = formatPesos(owedAt(line.name, line.due));
  const avatar = (
    <span className="rm-avatar" aria-hidden="true">
      {initials(line.name)}
    </span>
  );

  if (settled) {
    return (
      <article className="rm-row">
        {avatar}
        <div>
          <h3 className="rm-row__name">{line.name}</h3>
          <span className="rm-row__sub">{line.subject}</span>
        </div>
        <strong className="rm-row__amount rm-money">{amount}</strong>
        <p className="rm-row__why">
          <b className="rm-ink-success">Pagado hoy</b>
          <span className="rm-row__sub">Recibo listo para enviar</span>
        </p>
        <div className="rm-row__acts">
          <button type="button" className="rm-btn rm-btn--quiet" onClick={onUndo}>
            Deshacer
          </button>
        </div>
      </article>
    );
  }

  return (
    <article className="rm-row">
      {avatar}
      <div>
        <h3 className="rm-row__name">{line.name}</h3>
        <span className="rm-row__sub">{line.subject}</span>
      </div>
      <strong className="rm-row__amount rm-money">{amount}</strong>
      <p className="rm-row__why">
        <b className={`rm-ink-${line.tone}`}>{line.reason}</b>
        <span className="rm-row__sub">{line.note}</span>
      </p>
      <div className="rm-row__acts">
        <button
          type="button"
          className="rm-btn rm-btn--line"
          onClick={onRemind}
          disabled={reminded}
        >
          <RmIcon name="chat" />
          {reminded ? "Así se ve" : "Recordar"}
        </button>
        <button type="button" className="rm-btn rm-btn--tonal" onClick={onSettle}>
          Registrar pago
        </button>
      </div>
    </article>
  );
}

export default function LandingDemo() {
  const [settled, setSettled] = useState<readonly string[]>([]);
  const [reminded, setReminded] = useState<string | null>(null);
  const [note, setNote] = useState<Note>({ kind: "start" });

  const strip = monthStrip(exampleItems(settled), EXAMPLE_TODAY);
  const todaySettled = settled.includes(HOY.name);

  function settle(name: string) {
    setSettled((list) => [...list, name]);
    setReminded(null);
    setNote({ kind: "settled", name });
  }

  function undo(name: string) {
    setSettled((list) => list.filter((n) => n !== name));
    setReminded(null);
    setNote({ kind: "undone" });
  }

  function remind(name: string) {
    setReminded(name);
    setNote({ kind: "reminded" });
  }

  return (
    <div className="rm-demo" role="region" aria-label="Ejemplo de Cobranza">
      <div className="rm-demo__in">
        <p className="rm-small rm-muted" aria-live="polite">
          {noteText(note)}
        </p>
        <MonthPanel
          strip={strip}
          customer="inquilino"
          customerPlural="inquilinos"
        />
        <div className="rm-stack">
          <section className="rm-group" data-tone="danger">
            <div className="rm-group__head">
              <h2 className="rm-h2">Vencidos</h2>
              <span className="rm-group__sum">
                {formatPesos(strip.overdueCentavos)}
              </span>
            </div>
            <div className="rm-panel">
              {VENCIDOS.map((line) => (
                <LineRow
                  key={line.name}
                  line={line}
                  settled={settled.includes(line.name)}
                  reminded={reminded === line.name}
                  onRemind={() => remind(line.name)}
                  onSettle={() => settle(line.name)}
                  onUndo={() => undo(line.name)}
                />
              ))}
            </div>
          </section>
          <section
            className="rm-group"
            data-tone={todaySettled ? "success" : "warning"}
          >
            <div className="rm-group__head">
              <h2 className="rm-h2">Hoy</h2>
              <span className="rm-group__sum">
                {todaySettled ? "Listo" : formatPesos(owedAt(HOY.name, HOY.due))}
              </span>
            </div>
            <div className="rm-panel">
              <LineRow
                line={HOY}
                settled={todaySettled}
                reminded={reminded === HOY.name}
                onRemind={() => remind(HOY.name)}
                onSettle={() => settle(HOY.name)}
                onUndo={() => undo(HOY.name)}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
