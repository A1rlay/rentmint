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
    <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
      <input
        type="search"
        placeholder="Buscar por nombre o dirección…"
        defaultValue={sp.get("q") ?? ""}
        onChange={(e) => push("q", e.target.value)}
        className="flex-1 rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground"
      />
      <select
        defaultValue={sp.get("filter") ?? "all"}
        onChange={(e) => push("filter", e.target.value)}
        className="rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
      >
        <option value="all">Todos</option>
        <option value="overdue">Vencidos</option>
        <option value="upcoming">Próximos (7 días)</option>
      </select>
      <select
        defaultValue={sp.get("sort") ?? "added"}
        onChange={(e) => push("sort", e.target.value)}
        className="rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
      >
        <option value="added">Más recientes</option>
        <option value="due">Próximo vencimiento</option>
        <option value="name">Nombre A–Z</option>
        <option value="rent">Mayor renta</option>
      </select>
    </div>
  );
}
