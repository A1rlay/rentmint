"use client";

import { useState } from "react";
import Link from "next/link";
import { RmIcon } from "@/app/_components/icons";
import { initials } from "@/lib/money";

export type DirectoryRow = {
  id: string;
  name: string;
  subject: string;
  group: string | null;
  tone: "danger" | "warning" | "info" | "success" | "neutral";
  status: string;
  owes: boolean;
  next: string;
  onTime: number | null;
  paidCount: string;
  amount: string;
};

type Props = {
  rows: DirectoryRow[];
  groups: string[];
  customerLabel: string;
  amountLabel: string;
};

type OwesFilter = "all" | "owes" | "ok";

const NAME_PREFIX = "name:";

function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export default function Directory({ rows, groups, customerLabel, amountLabel }: Props) {
  const [query, setQuery] = useState("");
  const [owes, setOwes] = useState<OwesFilter>("all");
  const [group, setGroup] = useState("all");

  const needle = fold(query.trim());
  const visible = rows.filter((row) => {
    if (
      needle !== "" &&
      ![row.name, row.subject, row.group ?? ""].some((value) => fold(value).includes(needle))
    ) {
      return false;
    }
    if (owes === "owes" && !row.owes) return false;
    if (owes === "ok" && row.owes) return false;
    if (group === "none") return row.group === null;
    if (group.startsWith(NAME_PREFIX)) return row.group === group.slice(NAME_PREFIX.length);
    return true;
  });

  const clear = () => {
    setQuery("");
    setOwes("all");
    setGroup("all");
  };

  return (
    <>
      <div className="rm-tools">
        <div className="rm-search">
          <RmIcon name="buscar" />
          <input
            className="rm-input"
            type="search"
            placeholder="Buscar por nombre o dirección"
            aria-label="Buscar por nombre o dirección"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <fieldset className="rm-seg" aria-label="Estado">
          <label>
            <input
              type="radio"
              name="estado"
              checked={owes === "all"}
              onChange={() => setOwes("all")}
            />
            Todos
          </label>
          <label>
            <input
              type="radio"
              name="estado"
              checked={owes === "owes"}
              onChange={() => setOwes("owes")}
            />
            Deben
          </label>
          <label>
            <input
              type="radio"
              name="estado"
              checked={owes === "ok"}
              onChange={() => setOwes("ok")}
            />
            Al corriente
          </label>
        </fieldset>
        {groups.length > 0 && (
          <select
            className="rm-input rm-select"
            aria-label="Grupo"
            value={group}
            onChange={(event) => setGroup(event.target.value)}
          >
            <option value="all">Todos los grupos</option>
            {groups.map((name) => (
              <option key={name} value={`${NAME_PREFIX}${name}`}>
                {name}
              </option>
            ))}
            <option value="none">Sin grupo</option>
          </select>
        )}
      </div>

      <div className="rm-dir__head" aria-hidden="true">
        <span />
        <span>{customerLabel}</span>
        <span data-col="group">Grupo</span>
        <span>Estado</span>
        <span>Próximo pago</span>
        <span>Paga a tiempo</span>
        <span data-col="rent">{amountLabel}</span>
        <span />
      </div>

      {visible.length === 0 ? (
        <div className="rm-panel rm-empty">
          <h2 className="rm-h2">Nadie coincide con tu búsqueda</h2>
          <button type="button" className="rm-btn rm-btn--quiet" onClick={clear}>
            Quitar filtros
          </button>
        </div>
      ) : (
        <ul className="rm-panel rm-dir">
          {visible.map((row) => (
            <li key={row.id} className="rm-dir__row" data-tone={row.tone}>
              <span className="rm-avatar" aria-hidden="true">
                {initials(row.name)}
              </span>
              <div>
                <Link href={`/tenants/${row.id}`} className="rm-row__name">
                  {row.name}
                </Link>
                <span className="rm-row__sub">{row.subject}</span>
              </div>
              <span data-col="group">{row.group ?? "Sin grupo"}</span>
              <span className="rm-status" data-col="st">
                {row.status}
              </span>
              <span data-col="next" className="rm-num">
                {row.next}
              </span>
              <span data-col="punct" className="rm-num">
                {row.onTime === null ? (
                  <span className="rm-muted">Sin historial</span>
                ) : (
                  <>
                    <span className="rm-meter">
                      <i style={{ width: `${row.onTime}%` }} />
                    </span>
                    {row.onTime}%
                  </>
                )}
              </span>
              <span data-col="rent" className="rm-money">
                {row.amount}
              </span>
              <span data-col="go">
                <RmIcon name="ir" />
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
