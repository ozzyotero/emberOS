import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { isAdminConfigured, supabaseAdmin } from "@/lib/supabase/admin";
import { isOrderCode } from "@/lib/order-form";
import { onFileFrom, type OnFile } from "@/lib/retailer-documents";

/** PRIVATE bucket. Never the public assets bucket: these are licenses and tax papers. */
export const DOCUMENTS_BUCKET = "retailer-documents";

export const documentStorageReady = () => isAdminConfigured();

/** Make the private bucket the first time it's needed. Refuses to use one that is public. */
export async function ensureDocumentsBucket(): Promise<boolean> {
  try {
    const sb = supabaseAdmin();
    const { data: existing } = await sb.storage.getBucket(DOCUMENTS_BUCKET);
    if (existing) return existing.public === false;
    const { error } = await sb.storage.createBucket(DOCUMENTS_BUCKET, { public: false, fileSizeLimit: 8 * 1024 * 1024 });
    return !error;
  } catch {
    return false;
  }
}

// The browser keeps a random token; only its hash is stored. It lets the
// form say "already on file" on a later visit from the same phone or computer.
const DEVICE_COOKIE = "hl_order_device";
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const validToken = (v: string | undefined): v is string => Boolean(v && /^[a-f0-9]{48}$/.test(v));

/** The hash for this browser, or null if it has never uploaded or ordered. Sets nothing. */
export async function readDeviceHash(): Promise<string | null> {
  const token = (await cookies()).get(DEVICE_COOKIE)?.value;
  return validToken(token) ? hash(token) : null;
}

/** As above, but gives the browser a token if it has none. Only callable from a server action. */
export async function ensureDeviceHash(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(DEVICE_COOKIE)?.value;
  if (validToken(existing)) return hash(existing);
  const token = randomBytes(24).toString("hex");
  jar.set(DEVICE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/order",
    maxAge: 60 * 60 * 24 * 365 * 2,
  });
  return hash(token);
}

export async function prospectIdForCode(code: string | null | undefined): Promise<string | null> {
  if (!code || !isOrderCode(code)) return null;
  const link = await prisma.orderFormLink.findUnique({ where: { code }, select: { prospectId: true } });
  return link?.prospectId ?? null;
}

const owners = (prospectId: string | null, deviceHash: string | null) =>
  [prospectId ? { prospectId } : null, deviceHash ? { deviceHash } : null].filter(
    (x): x is { prospectId: string } | { deviceHash: string } => x !== null,
  );

/** Which documents this account or this browser already gave us. Dates only, never the files. */
export async function documentsOnFile(prospectId: string | null, deviceHash: string | null): Promise<OnFile> {
  const or = owners(prospectId, deviceHash);
  if (or.length === 0) return {};
  try {
    const rows = await prisma.retailerDocument.findMany({ where: { OR: or }, select: { kind: true, createdAt: true } });
    return onFileFrom(rows);
  } catch {
    return {};
  }
}

export type StaffDocument = { id: string; kind: string; fileName: string; byteSize: number; createdAt: string };

/** For signed-in staff: the documents that belong to a prospect and/or a browser. */
export async function staffDocuments(prospectId: string | null, deviceHash: string | null): Promise<StaffDocument[]> {
  const or = owners(prospectId, deviceHash);
  if (or.length === 0) return [];
  try {
    const rows = await prisma.retailerDocument.findMany({ where: { OR: or }, orderBy: { createdAt: "desc" }, take: 20 });
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      fileName: r.fileName,
      byteSize: r.byteSize,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch {
    return [];
  }
}
