"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type ModalProps = {
  onClose: () => void;
  children: React.ReactNode;
  /** id of an element inside the modal that names it (preferred over `label`). */
  labelledBy?: string;
  /** Accessible name when there's no visible heading to point `labelledBy` at. */
  label?: string;
  /** Overlay background — defaults to a 50% scrim; document previews use 80%. */
  overlayBg?: string;
  /** Overrides the overlay's flex alignment/padding, e.g. for a mobile bottom sheet. */
  overlayAlignClassName?: string;
  panelClassName?: string;
};

/**
 * Shared modal shell: traps focus inside the dialog, moves focus in on open
 * and restores it to the trigger on close, closes on Escape, and exposes the
 * dialog to assistive tech via role="dialog"/aria-modal. Backdrop click closes
 * (children should call `e.stopPropagation()` on their own click if they need
 * to opt out — the panel wrapper already does this for you).
 *
 * lib/confirm.tsx's ConfirmProvider re-implements a similar overlay and has
 * the same gaps (no focus trap, no Escape-to-close, no role="dialog"). It's
 * outside this pass's file scope (anything under lib/), but should adopt this
 * component's pattern next time it's touched.
 */
export default function Modal({
  onClose,
  children,
  labelledBy,
  label,
  overlayBg = "bg-black/50",
  overlayAlignClassName = "items-center justify-center p-4",
  panelClassName = "",
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  // Keep the ref pointed at the latest onClose without making the mount
  // effect below depend on it (that would re-run — and re-steal focus —
  // every time the parent re-renders with a new inline callback).
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const firstFocusable = panel?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    (firstFocusable ?? panel)?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      previouslyFocused?.focus?.();
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 z-50 ${overlayBg} flex ${overlayAlignClassName}`}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        tabIndex={-1}
        className={`bg-card border border-card-border shadow-xl outline-none ${panelClassName}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
