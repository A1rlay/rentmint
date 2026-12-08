const MAGIC: Record<string, (b: Uint8Array) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) =>
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/webp": (b) =>
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50,
  "application/pdf": (b) =>
    b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46,
};

/** Verifies actual file bytes match one of the allowed MIME types. */
export async function checkMagicBytes(
  file: File,
  allowed: string[]
): Promise<boolean> {
  // Only the first 12 bytes are inspected, so only those are read: the
  // callers read the whole file again right after, and a lease scan is 15 MB.
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  return allowed.some((mime) => MAGIC[mime]?.(bytes) ?? false);
}
