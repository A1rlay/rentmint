"use client";

export default function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="ml-auto rounded-lg bg-primary text-white px-4 py-2 text-sm font-semibold hover:opacity-90 transition-opacity"
    >
      🖨 Imprimir / Guardar PDF
    </button>
  );
}
