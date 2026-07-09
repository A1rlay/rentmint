"use client";

import { useTransition } from "react";
import { archiveTenant } from "@/app/(app)/tenants/actions";
import { useConfirm } from "@/lib/confirm";

export default function ArchiveButton({ tenantId }: { tenantId: string }) {
  const [pending, startTransition] = useTransition();
  const { confirm } = useConfirm();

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
      await archiveTenant(tenantId);
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      className="text-xs sm:text-sm border border-red-200 text-destructive rounded-lg px-2.5 sm:px-3 py-1 sm:py-1.5 hover:bg-red-50 transition-colors disabled:opacity-50"
    >
      {pending ? "Archivando…" : "Archivar"}
    </button>
  );
}
