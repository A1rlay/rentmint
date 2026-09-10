"use client";

import { useTransition, useState } from "react";
import { generateInviteLink, revokeInviteLink } from "@/app/(app)/tenants/actions";
import { useToast } from "@/lib/toast";
import { useConfirm } from "@/lib/confirm";
import type { VerticalCopy } from "@/lib/verticals";

type Props = {
  tenantId: string;
  currentToken: string | null;
  revokedAt: Date | null;
  copy: VerticalCopy;
};

/**
 * The customer's only way in. Links do not expire on a timer — a financing
 * customer needs theirs for years — so access ends only when the owner
 * revokes it here.
 */
export default function InviteLink({
  tenantId,
  currentToken,
  revokedAt,
  copy,
}: Props) {
  const [pending, startTransition] = useTransition();
  const [token, setToken] = useState(currentToken);
  const [revoked, setRevoked] = useState<Date | null>(revokedAt);
  const { toast } = useToast();
  const { confirm } = useConfirm();

  const isActive = Boolean(token) && !revoked;

  const portalUrl = token
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/portal/${token}`
    : null;

  // The confirm() await MUST happen outside startTransition. Inside, the
  // dialog's state update is trapped in the pending transition, so the modal
  // never paints, the user never answers, and the promise never resolves —
  // the button silently does nothing. ArchiveButton has always done it this
  // way; this component did not.
  async function handleGenerate() {
    if (isActive) {
      const ok = await confirm({
        title: "¿Generar un enlace nuevo?",
        message: `El enlace actual dejará de funcionar. Si tu ${copy.customer} ya lo tiene guardado, tendrás que enviarle el nuevo.`,
        confirmLabel: "Generar nuevo",
      });
      if (!ok) return;
    }
    startTransition(async () => {
      const result = await generateInviteLink(tenantId);
      if (result.token) {
        setToken(result.token);
        setRevoked(null);
        toast(`Enlace generado. Compártelo con tu ${copy.customer}.`);
      } else if (result.error) {
        toast(result.error, "error");
      }
    });
  }

  async function handleRevoke() {
    const ok = await confirm({
      title: "¿Revocar el enlace?",
      message: `Tu ${copy.customer} dejará de ver su información y su historial de pagos. Puedes generar uno nuevo cuando quieras.`,
      confirmLabel: "Revocar",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await revokeInviteLink(tenantId);
      if (result.ok) {
        setRevoked(new Date());
        toast("Enlace revocado");
      } else if (result.error) {
        toast(result.error, "error");
      }
    });
  }

  function handleCopy() {
    if (!portalUrl) return;
    navigator.clipboard.writeText(portalUrl).then(() => toast("Enlace copiado"));
  }

  return (
    <div className="app-card p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            Enlace para {copy.customer}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Ve su información sin crear cuenta. No caduca — sigue activo hasta que
            lo revoques.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {isActive && (
            <button
              type="button"
              onClick={handleRevoke}
              disabled={pending}
              className="text-xs border border-card-border rounded-lg px-3 py-1.5 text-muted-foreground hover:text-destructive hover:border-destructive transition-colors disabled:opacity-50"
            >
              Revocar
            </button>
          )}
          <button
            type="button"
            onClick={handleGenerate}
            disabled={pending}
            className="text-xs border border-card-border rounded-lg px-3 py-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50"
          >
            {pending ? "…" : isActive ? "Regenerar" : "Generar enlace"}
          </button>
        </div>
      </div>

      {isActive && portalUrl && (
        <div className="flex items-center gap-2">
          <input
            readOnly
            value={portalUrl}
            aria-label="Enlace del cliente"
            className="flex-1 rounded-lg border border-card-border bg-muted px-3 py-2 text-xs text-muted-foreground min-w-0 truncate"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="flex-shrink-0 text-xs font-semibold px-3 py-2 rounded-lg bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
          >
            Copiar
          </button>
        </div>
      )}

      {token && revoked && (
        <p className="text-xs border alert-warning rounded-lg px-3 py-2">
          Revocado el{" "}
          {revoked.toLocaleDateString("es-MX", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
          . Genera uno nuevo para restablecer el acceso.
        </p>
      )}
    </div>
  );
}
