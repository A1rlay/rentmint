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
          <div className="flex flex-col w-full h-full">
            <embed src={doc.url} type="application/pdf" className="flex-1 w-full" />
            <div className="flex-shrink-0 border-t border-card-border bg-card px-4 py-2 text-center">
              <a
                href={doc.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-primary underline"
              >
                Abrir en nueva pestaña ↗
              </a>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-2 right-2 w-8 h-8 bg-white rounded-full text-foreground font-bold shadow flex items-center justify-center hover:bg-muted"
        >
          ×
        </button>
      </div>
    </div>
  );
}
