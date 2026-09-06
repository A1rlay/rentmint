"use client";

import { useState } from "react";
import Modal from "./modal";

export type ViewableDocument = { url: string; mimeType: string; filename: string };

export function useDocumentViewer() {
  const [doc, setDoc] = useState<ViewableDocument | null>(null);
  return { doc, open: setDoc, close: () => setDoc(null) };
}

export function DocumentViewerModal({
  doc,
  onClose,
}: {
  doc: ViewableDocument | null;
  onClose: () => void;
}) {
  if (!doc) return null;
  const isImage = doc.mimeType.startsWith("image/");

  return (
    <Modal
      onClose={onClose}
      label={doc.filename}
      overlayBg="bg-black/80"
      panelClassName="relative w-full max-w-3xl h-[85vh] rounded-xl overflow-hidden"
    >
      {/* Plain <img>, not next/image: this shows arbitrary user-uploaded
          receipts/documents of unknown, variable aspect ratio via object-contain
          inside a fixed-size box (no CLS risk either way). Two things also rule
          out next/image here: the src is the session-gated /api/documents/[id]
          route, and next/image's internal fetch for local sources drops
          cookies (confirmed — see the `unoptimized` notes on the avatar
          Image usages), so the optimizer would 400 on every open; and the mime
          type isn't always an image (PDFs render the fallback branch below),
          so a single Image element can't cover both cases anyway. */}
      {isImage ? (
        <img src={doc.url} alt={doc.filename} className="w-full h-full object-contain" />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-5 p-8 text-center">
          <div className="text-5xl">📄</div>
          <p className="text-foreground font-medium">{doc.filename}</p>
          <a
            href={doc.url}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg bg-primary text-white px-6 py-3 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Abrir en nueva pestaña ↗
          </a>
        </div>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar"
        className="absolute top-2 right-2 w-8 h-8 bg-card border border-card-border rounded-full text-foreground font-bold shadow flex items-center justify-center hover:bg-muted"
      >
        ×
      </button>
    </Modal>
  );
}
