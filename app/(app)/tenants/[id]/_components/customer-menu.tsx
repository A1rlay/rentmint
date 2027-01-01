"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RmIcon } from "@/app/_components/icons";
import ArchiveButton from "./archive-button";

export default function CustomerMenu({
  tenantId,
  name,
  customerPlural,
  hasActiveLink,
  groupName,
}: {
  tenantId: string;
  name: string;
  customerPlural: string;
  hasActiveLink: boolean;
  groupName: string | null;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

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

  return (
    <div ref={menuRef} className="rm-menu">
      <button
        type="button"
        className="rm-btn rm-btn--line rm-btn--icon"
        aria-label="Más acciones"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <RmIcon name="mas" />
      </button>
      {open && (
        // Any choice closes the menu: the links navigate away, and the
        // archive button opens its own confirmation.
        <div className="rm-menu__list" onClick={() => setOpen(false)}>
          <Link href={`/tenants/${tenantId}/edit`} className="rm-btn rm-btn--quiet justify-start">
            <RmIcon name="editar" />
            Editar datos
          </Link>
          <Link href={`/tenants/${tenantId}/export`} className="rm-btn rm-btn--quiet justify-start">
            <RmIcon name="bajar" />
            Descargar expediente
          </Link>
          <ArchiveButton
            tenantId={tenantId}
            name={name}
            customerPlural={customerPlural}
            hasActiveLink={hasActiveLink}
            groupName={groupName}
          />
        </div>
      )}
    </div>
  );
}
