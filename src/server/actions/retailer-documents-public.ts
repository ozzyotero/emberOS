"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { checkRate } from "@/lib/rate-limit";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  DOCUMENT_MAX_BYTES,
  cleanFileName,
  documentLabel,
  isDocumentKind,
  sniffDocument,
} from "@/lib/retailer-documents";
import {
  DOCUMENTS_BUCKET,
  documentStorageReady,
  ensureDeviceHash,
  ensureDocumentsBucket,
  prospectIdForCode,
} from "@/server/retailer-documents";

// Backstops that work even without the rate limiter: nobody gets to fill the storage.
const PER_DEVICE_PER_DAY = 8;
const EVERYONE_PER_DAY = 150;

/**
 * PUBLIC: a retailer uploads their tobacco license or resale certificate from
 * /order without signing in. Only PDFs, JPEGs and PNGs, checked by their
 * bytes. The file goes to a private bucket; nothing is ever sent back.
 */
export async function uploadRetailerDocument(
  formData: FormData,
): Promise<{ ok: true; kind: string; uploadedAt: string } | { ok: false; error: string }> {
  const TRY_LATER = "We couldn't take the file just now. You can send your order anyway and give us the document later.";

  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const rate = await checkRate("order-doc", ip, 12, "1 h");
  if (!rate.success) return { ok: false, error: "Too many uploads from this connection. Please try again later." };

  const kind = formData.get("kind");
  const file = formData.get("file");
  const code = formData.get("code");
  if (!isDocumentKind(kind)) return { ok: false, error: "That upload wasn't valid." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file first." };
  if (file.size > DOCUMENT_MAX_BYTES) {
    return { ok: false, error: "That file is too big. Use a PDF or a photo under 6 MB." };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffDocument(bytes);
  if (!type) return { ok: false, error: "Use a PDF, or a JPG or PNG photo of the document." };

  if (!documentStorageReady()) return { ok: false, error: TRY_LATER };

  try {
    const deviceHash = await ensureDeviceHash();
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [mine, everyone] = await Promise.all([
      prisma.retailerDocument.count({ where: { deviceHash, createdAt: { gte: since } } }),
      prisma.retailerDocument.count({ where: { createdAt: { gte: since } } }),
    ]);
    if (mine >= PER_DEVICE_PER_DAY || everyone >= EVERYONE_PER_DAY) {
      return { ok: false, error: "We can't take more uploads today. Send your order and we'll get the document from you directly." };
    }

    if (!(await ensureDocumentsBucket())) return { ok: false, error: TRY_LATER };
    const prospectId = await prospectIdForCode(typeof code === "string" ? code : null);
    const now = new Date();
    const storagePath = `${kind}/${now.getUTCFullYear()}/${randomBytes(16).toString("hex")}.${type.ext}`;
    const { error } = await supabaseAdmin()
      .storage.from(DOCUMENTS_BUCKET)
      .upload(storagePath, Buffer.from(bytes), { contentType: type.contentType, upsert: false });
    if (error) return { ok: false, error: TRY_LATER };

    try {
      const row = await prisma.retailerDocument.create({
        data: {
          kind,
          prospectId,
          deviceHash,
          storagePath,
          fileName: cleanFileName(file.name, type.ext),
          contentType: type.contentType,
          byteSize: bytes.length,
        },
      });
      if (prospectId) {
        await prisma.prospectActivity
          .create({ data: { prospectId, kind: "NOTE", summary: `${documentLabel(kind)} uploaded from the order form` } })
          .catch(() => undefined);
        revalidatePath(`/prospects/${prospectId}`);
      }
      revalidatePath("/order-requests");
      return { ok: true, kind, uploadedAt: row.createdAt.toISOString() };
    } catch {
      // No record means nobody could ever find the file, so don't keep it.
      await supabaseAdmin().storage.from(DOCUMENTS_BUCKET).remove([storagePath]).catch(() => undefined);
      return { ok: false, error: TRY_LATER };
    }
  } catch {
    return { ok: false, error: TRY_LATER };
  }
}
