"use client";

import { useTransition } from "react";
import { archiveTenant } from "@/app/(app)/tenants/actions";

export default function ArchiveButton({ tenantId }: { tenantId: string }) {
  const [pending, startTransition] = useTransition();

  function handleClick() {
    if (!confirm("¿Archivar este inquilino? Podrás ver su historial pero no aparecerá en el panel principal.")) return;
    startTransition(() => archiveTenant(tenantId));
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      className="text-sm border border-red-200 text-destructive rounded-lg px-3 py-1.5 hover:bg-red-50 transition-colors disabled:opacity-50"
    >
      {pending ? "Archivando…" : "Archivar"}
    </button>
  );
}
