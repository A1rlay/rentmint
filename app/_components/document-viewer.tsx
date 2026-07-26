"use client";

import { useState } from "react";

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
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl h-[85vh] bg-card rounded-xl overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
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
          className="absolute top-2 right-2 w-8 h-8 bg-card border border-card-border rounded-full text-foreground font-bold shadow flex items-center justify-center hover:bg-muted"
        >
          ×
        </button>
      </div>
    </div>
  );
}
