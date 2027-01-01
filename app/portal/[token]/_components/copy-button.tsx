"use client";

import { useEffect, useRef, useState } from "react";

const COPIED_FOR_MS = 1600;

export default function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }
    setCopied(true);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPIED_FOR_MS);
  }

  return (
    <button type="button" className="rm-btn rm-btn--primary" onClick={copy}>
      {copied ? "Copiado" : "Copiar"}
    </button>
  );
}
