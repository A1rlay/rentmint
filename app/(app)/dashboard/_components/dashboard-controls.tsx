"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

/** How long typing must pause before the list is asked for again. */
const SEARCH_DEBOUNCE_MS = 250;

export default function DashboardControls() {
  const router = useRouter();
  const sp = useSearchParams();

  const searchRef = useRef<HTMLInputElement>(null);
  const filterRef = useRef<HTMLSelectElement>(null);
  const sortRef = useRef<HTMLSelectElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * Navigate to whatever the three controls say right now.
   *
   * The controls are uncontrolled, so the DOM is the source of truth and is
   * read at the moment of navigating — not captured when a key was pressed.
   * That is what keeps fast typing safe: a timer that fires late still sends
   * the newest text, and changing a select while a search is pending sends
   * both, in one navigation, instead of one overwriting the other.
   */
  function apply() {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const params = new URLSearchParams(sp.toString());
    const set = (key: string, value: string, fallback: string) => {
      if (value && value !== fallback) params.set(key, value);
      else params.delete(key);
    };
    set("q", searchRef.current?.value ?? "", "");
    set("filter", filterRef.current?.value ?? "all", "all");
    set("sort", sortRef.current?.value ?? "added", "added");

    const next = params.toString();
    router.replace(next ? `/dashboard?${next}` : "/dashboard", { scroll: false });
  }

  /**
   * Each navigation re-renders the whole dashboard on the server, so typing
   * waits for a pause instead of firing per keystroke ("garcia" was six
   * renders, now one). Enter and the selects skip the wait.
   */
  function applySoon() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(apply, SEARCH_DEBOUNCE_MS);
  }

  // Leaving the page with a search still pending must not navigate back here.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  return (
    // Three stacked full-width rows pushed the first customer card below the
    // fold on a 390px screen. Search keeps the full width it needs; the two
    // selects pair up beside each other, and `sm:contents` dissolves their
    // wrapper so the desktop row is unchanged.
    //
    // A <form> so that Enter (and the "search" key on a phone keyboard)
    // submits: that applies a pending search immediately.
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      className="space-y-2 sm:space-y-0 sm:flex sm:flex-row sm:gap-3 sm:items-center"
    >
      <input
        ref={searchRef}
        type="search"
        aria-label="Buscar por nombre o dirección"
        placeholder="Buscar por nombre o dirección…"
        defaultValue={sp.get("q") ?? ""}
        onChange={applySoon}
        className="w-full sm:flex-1 sm:min-w-0 rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground"
      />
      <div className="grid grid-cols-2 gap-2 sm:contents">
        <select
          ref={filterRef}
          aria-label="Filtrar por estado de pago"
          defaultValue={sp.get("filter") ?? "all"}
          onChange={apply}
          className="w-full sm:w-auto sm:flex-none rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="all">Todos</option>
          <option value="overdue">Vencidos</option>
          <option value="unpaid">Sin pagar este mes</option>
        </select>
        <select
          ref={sortRef}
          aria-label="Ordenar la lista"
          defaultValue={sp.get("sort") ?? "added"}
          onChange={apply}
          className="w-full sm:w-auto sm:flex-none rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="added">Más recientes</option>
          <option value="due">Próximo vencimiento</option>
          <option value="name">Nombre A–Z</option>
          <option value="rent">Mayor monto</option>
        </select>
      </div>
    </form>
  );
}
