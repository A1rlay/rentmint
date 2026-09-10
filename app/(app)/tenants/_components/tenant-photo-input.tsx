"use client";

import Image from "next/image";
import { useState, useRef } from "react";
import { IconUser } from "@/app/_components/icons";

type Props = {
  currentPhotoUrl: string | null;
  /** e.g. "Foto del cliente" — supplied by the caller so the wording follows
   *  the account's vertical instead of hard-coding "inquilino". */
  label: string;
};

export default function TenantPhotoInput({ currentPhotoUrl, label }: Props) {
  const [preview, setPreview] = useState<string | null>(currentPhotoUrl);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
  }

  return (
    <div className="flex items-center gap-4">
      <div className="relative w-20 h-20 rounded-full overflow-hidden bg-muted flex-shrink-0 border border-card-border">
        {preview ? (
          <Image
            src={preview}
            alt={label}
            fill
            className="object-cover"
            sizes="80px"
            // Always unoptimized: a freshly-picked file is a client-only
            // blob: URL (next/image's optimizer can't fetch those at all),
            // and an already-saved photo is served from the session-gated
            // /api/documents/[id] route — next/image's internal fetch for
            // local sources doesn't forward the request's cookies, so the
            // optimizer would get a 401/404 from that route too. See the
            // same note on the other /api/documents avatar usages.
            unoptimized
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground">
            <IconUser className="h-8 w-8" />
          </div>
        )}
      </div>

      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="text-xs text-muted-foreground">JPEG, PNG o WebP · máx. 5 MB</p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="text-xs text-primary font-medium hover:underline"
        >
          {preview ? "Cambiar foto" : "Seleccionar foto"}
        </button>
        <input
          ref={inputRef}
          name="photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleChange}
        />
      </div>
    </div>
  );
}
