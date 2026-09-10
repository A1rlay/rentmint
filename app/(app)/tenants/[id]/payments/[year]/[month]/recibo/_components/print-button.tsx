"use client";

import { IconPrinter } from "@/app/_components/icons";

export default function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold hover:opacity-90 transition-opacity"
    >
      <IconPrinter className="h-4 w-4" />
      Imprimir
    </button>
  );
}
