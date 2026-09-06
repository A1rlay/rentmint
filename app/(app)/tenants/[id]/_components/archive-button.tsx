"use client";

import { useTransition } from "react";
import { archiveTenant } from "@/app/(app)/tenants/actions";
import { useConfirm } from "@/lib/confirm";
import { useToast } from "@/lib/toast";

export default function ArchiveButton({ tenantId }: { tenantId: string }) {
  const [pending, startTransition] = useTransition();
  const { confirm } = useConfirm();
  const { toast } = useToast();

  async function handleClick() {
    const ok = await confirm({
      title: "¿Archivar inquilino?",
      message:
        "El inquilino dejará de aparecer en el panel principal. Su historial de pagos se conserva.",
      confirmLabel: "Archivar",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      // On success archiveTenant() redirects (throws internally, handled by
      // Next's router) — this only returns on failure, e.g. an already-
      // archived tenant or a stale id from a race with another tab.
      const result = await archiveTenant(tenantId);
      if (!result.ok) toast(result.error ?? "No se pudo archivar el inquilino");
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      className="text-xs sm:text-sm border border-destructive/30 text-destructive rounded-lg px-2.5 sm:px-3 py-1 sm:py-1.5 hover:bg-destructive/10 transition-colors disabled:opacity-50"
    >
      {pending ? "Archivando…" : "Archivar"}
    </button>
  );
}
