"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

export default function DashboardControls() {
  const router = useRouter();
  const sp = useSearchParams();

  const push = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(sp.toString());
      if (value) params.set(key, value);
      else params.delete(key);
      router.replace(`/dashboard?${params.toString()}`, { scroll: false });
    },
    [router, sp]
  );

  return (
    // Three stacked full-width rows pushed the first customer card below the
    // fold on a 390px screen. Search keeps the full width it needs; the two
    // selects pair up beside each other, and `sm:contents` dissolves their
    // wrapper so the desktop row is unchanged.
    <div className="space-y-2 sm:space-y-0 sm:flex sm:flex-row sm:gap-3 sm:items-center">
      <input
        type="search"
        aria-label="Buscar clientes"
        placeholder="Buscar por nombre o dirección…"
        defaultValue={sp.get("q") ?? ""}
        onChange={(e) => push("q", e.target.value)}
        className="w-full sm:flex-1 sm:min-w-0 rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground"
      />
      <div className="grid grid-cols-2 gap-2 sm:contents">
        <select
          aria-label="Filtrar por estado de pago"
          defaultValue={sp.get("filter") ?? "all"}
          onChange={(e) => push("filter", e.target.value)}
          className="w-full sm:w-auto sm:flex-none rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="all">Todos</option>
          <option value="overdue">Vencidos</option>
          <option value="unpaid">Sin pagar este mes</option>
        </select>
        <select
          aria-label="Ordenar la lista"
          defaultValue={sp.get("sort") ?? "added"}
          onChange={(e) => push("sort", e.target.value)}
          className="w-full sm:w-auto sm:flex-none rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="added">Más recientes</option>
          <option value="due">Próximo vencimiento</option>
          <option value="name">Nombre A–Z</option>
          <option value="rent">Mayor renta</option>
        </select>
      </div>
    </div>
  );
}
