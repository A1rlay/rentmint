"use client";

import { useState } from "react";
import { DocumentViewerModal } from "@/app/_components/document-viewer";

export default function DocumentViewButton({
  url,
  mimeType,
  filename,
  label,
  className,
}: {
  url: string;
  mimeType: string;
  filename: string;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      {open && (
        <DocumentViewerModal doc={{ url, mimeType, filename }} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
