"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { undoPayment } from "@/app/(app)/cobranza/actions";
import { RmIcon } from "@/app/_components/icons";
import { useConfirm } from "@/lib/confirm";
import { useToast } from "@/lib/toast";

export default function UndoButton({
  tenantId,
  paymentId,
  receipt,
  variant,
}: {
  tenantId: string;
  paymentId: string;
  receipt: string | null;
  variant: "link" | "menu";
}) {
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { confirm } = useConfirm();
  const { toast } = useToast();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (menuRef.current && event.target instanceof Node && !menuRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // The confirm() await stays outside startTransition, as in ArchiveButton:
  // inside a transition the dialog never paints and the promise never settles.
  async function handleClick() {
    setOpen(false);
    const ok = await confirm({
      title: "¿Deshacer este pago?",
      message:
        "Volverá a aparecer como pendiente." +
        (receipt ? ` El recibo ${receipt} dejará de ser válido.` : ""),
      confirmLabel: "Deshacer pago",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await undoPayment(tenantId, paymentId);
      if (result.ok) {
        toast("Pago deshecho");
      } else {
        toast(result.error, "error");
      }
    });
  }

  if (variant === "link") {
    return (
      <button type="button" className="rm-link" disabled={pending} onClick={handleClick}>
        Deshacer pago
      </button>
    );
  }

  return (
    <div ref={menuRef} className="rm-menu">
      <button
        type="button"
        className="rm-btn rm-btn--quiet rm-btn--icon"
        aria-label="Más acciones de este pago"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <RmIcon name="mas" />
      </button>
      {open && (
        <div className="rm-menu__list">
          <button type="button" disabled={pending} onClick={handleClick}>
            Deshacer pago
          </button>
        </div>
      )}
    </div>
  );
}
