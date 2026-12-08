"use client";

import { useTransition } from "react";
import { archiveTenant } from "@/app/(app)/tenants/actions";
import { useConfirm } from "@/lib/confirm";
import { useToast } from "@/lib/toast";

export default function ArchiveButton({
  tenantId,
  name,
  customerPlural,
  hasActiveLink,
  groupName,
}: {
  tenantId: string;
  name: string;
  /** Vertical vocabulary: "inquilinos" / "clientes". */
  customerPlural: string;
  /** Their portal link works today — archiving turns it off. */
  hasActiveLink: boolean;
  /** The group they are in, if any — archived customers stop counting in it. */
  groupName: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const { confirm } = useConfirm();
  const { toast } = useToast();

  async function handleClick() {
    const ok = await confirm({
      title: `¿Archivar a ${name}?`,
      // Everything that stops, then what is kept and the way back. Unlike a
      // group, an archived customer can be restored — and the dialog says where.
      message:
        "Dejará de aparecer en tu inicio y en tus reportes" +
        (hasActiveLink ? ", y su enlace del portal dejará de abrir" : "") +
        (groupName ? `. Tampoco contará en el grupo «${groupName}»` : "") +
        `. Su historial de pagos se conserva y puedes restaurarlo cuando quieras desde Cuenta → ${
          customerPlural[0].toUpperCase() + customerPlural.slice(1)
        } archivados.`,
      confirmLabel: "Archivar",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      // On success archiveTenant() redirects (throws internally, handled by
      // Next's router) — this only returns on failure, e.g. an already-
      // archived tenant or a stale id from a race with another tab.
      const result = await archiveTenant(tenantId);
      if (!result.ok) {
        toast(
          result.error ?? "No pudimos archivarlo. Actualiza la página e inténtalo de nuevo.",
          "error"
        );
      }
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
