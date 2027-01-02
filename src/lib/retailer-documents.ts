/**
 * The two documents a retailer uploads once on the order form so their
 * account can be set up for tax purposes.
 */

export const DOCUMENT_KINDS = [
  { key: "tobacco-license", label: "Tobacco license", hint: "Your state or local retail tobacco license or permit." },
  { key: "resale-certificate", label: "Resale certificate", hint: "Your sales tax resale or reseller certificate." },
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number]["key"];

export const isDocumentKind = (v: unknown): v is DocumentKind => DOCUMENT_KINDS.some((k) => k.key === v);
export const documentLabel = (kind: string) => DOCUMENT_KINDS.find((k) => k.key === kind)?.label ?? kind;

export const DOCUMENT_MAX_BYTES = 6 * 1024 * 1024;
export const DOCUMENT_ACCEPT = "application/pdf,image/jpeg,image/png,image/*";

export type SniffedType = { contentType: "application/pdf" | "image/jpeg" | "image/png"; ext: "pdf" | "jpg" | "png" };

/**
 * What the file really is, from its first bytes. The name and the type the
 * browser reports are not trusted. Anything but a PDF, JPEG or PNG is null.
 */
export function sniffDocument(bytes: Uint8Array): SniffedType | null {
  const at = (i: number) => bytes[i];
  if (bytes.length < 8) return null;
  if (at(0) === 0x25 && at(1) === 0x50 && at(2) === 0x44 && at(3) === 0x46 && at(4) === 0x2d) {
    return { contentType: "application/pdf", ext: "pdf" };
  }
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return { contentType: "image/jpeg", ext: "jpg" };
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47 && at(4) === 0x0d && at(5) === 0x0a) {
    return { contentType: "image/png", ext: "png" };
  }
  return null;
}

/** A file name safe to show and store: no paths, no odd characters, not too long. */
export function cleanFileName(name: string, ext: string): string {
  const base = (name.split(/[\\/]/).pop() ?? "")
    .replace(/\.[^.]*$/, "")
    .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${base || "document"}.${ext}`;
}

/** Which kinds are on file, with the day each arrived (ISO), newest first wins. */
export type OnFile = Partial<Record<DocumentKind, string>>;

export function onFileFrom(rows: { kind: string; createdAt: Date }[]): OnFile {
  const out: OnFile = {};
  for (const r of [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())) {
    if (isDocumentKind(r.kind) && !out[r.kind]) out[r.kind] = r.createdAt.toISOString();
  }
  return out;
}

export const sizeText = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
