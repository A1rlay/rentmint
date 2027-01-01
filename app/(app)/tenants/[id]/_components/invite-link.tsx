"use client";

import { useEffect, useState, useTransition } from "react";
import { generateInviteLink, revokeInviteLink } from "@/app/(app)/tenants/actions";
import { formatES } from "@/lib/dates";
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
 * deactivates it here.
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
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();
  const { confirm } = useConfirm();

  const isActive = Boolean(token) && !revoked;

  const portalUrl = token
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/portal/${token}`
    : null;

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  // The confirm() await MUST happen outside startTransition. Inside, the
  // dialog's state update is trapped in the pending transition, so the modal
  // never paints, the user never answers, and the promise never resolves —
  // the button silently does nothing. ArchiveButton has always done it this
  // way; this component did not.
  async function handleGenerate() {
    if (isActive) {
      const ok = await confirm({
        destructive: true,
        title: "¿Generar un enlace nuevo?",
        message: `El enlace actual dejará de funcionar. Si tu ${copy.customer} ya lo tiene guardado, tendrás que enviarle el nuevo.`,
        confirmLabel: "Generar enlace nuevo",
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
      title: "¿Desactivar el enlace?",
      message: `Tu ${copy.customer} dejará de ver sus pagos, recibos y avisos: el enlace que tiene ya no abrirá. Puedes generar uno nuevo cuando quieras.`,
      confirmLabel: "Desactivar enlace",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await revokeInviteLink(tenantId);
      if (result.ok) {
        setRevoked(new Date());
        toast("Enlace desactivado. El anterior ya no abre.", "info");
      } else if (result.error) {
        toast(result.error, "error");
      }
    });
  }

  function handleCopy() {
    if (!portalUrl) return;
    navigator.clipboard.writeText(portalUrl).then(
      () => {
        setCopied(true);
        toast("Enlace copiado. Pégalo en WhatsApp para enviárselo.");
      },
      // Clipboard blocked (permissions, insecure origin): the field is still
      // there to copy by hand, and saying nothing looked like a dead button.
      () => toast("No pudimos copiarlo. Mantén presionado el enlace y cópialo a mano.", "error")
    );
  }

  return (
    <section className="rm-panel rm-panel--pad">
      <h2 className="rm-h2">Su página de pagos</h2>
      {isActive && portalUrl ? (
        <>
          <p className="rm-small rm-muted mt-1">
            Ve lo que debe, cómo pagarte y sus recibos. Sin contraseña.
          </p>
          <div className="rm-copy mt-4">
            <span>{portalUrl.replace(/^https?:\/\//, "")}</span>
            <button type="button" className="rm-btn rm-btn--tonal" onClick={handleCopy}>
              {copied ? "Copiado" : "Copiar"}
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <a
              className="rm-link"
              href={portalUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir
            </a>
            <button type="button" className="rm-link" onClick={handleGenerate} disabled={pending}>
              {pending ? "Generando…" : "Cambiar enlace"}
            </button>
            <button type="button" className="rm-link" onClick={handleRevoke} disabled={pending}>
              Desactivar
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="rm-small rm-muted mt-1">
            Dale un enlace para que vea lo que debe y cómo pagarte.
          </p>
          {revoked && (
            <p className="rm-small rm-muted mt-1">
              Desactivaste el enlace anterior el {formatES(revoked, "d 'de' MMMM")}.
            </p>
          )}
          <button
            type="button"
            className="rm-btn rm-btn--primary mt-4"
            onClick={handleGenerate}
            disabled={pending}
          >
            {pending ? "Generando…" : "Crear enlace"}
          </button>
        </>
      )}
    </section>
  );
}
