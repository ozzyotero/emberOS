"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isAdmin, requireUser } from "@/server/auth";
import { audit } from "@/server/audit";
import { DOCUMENTS_BUCKET } from "@/server/retailer-documents";

type Fail = { ok: false; error: string };

/** A link to one document that works for one minute. Signed-in staff only. */
export async function openRetailerDocument(id: string): Promise<{ ok: true; id: string; url: string } | Fail> {
  const user = await requireUser();
  try {
    const doc = await prisma.retailerDocument.findUnique({ where: { id } });
    if (!doc) return { ok: false, error: "That document is no longer on file." };
    const { data, error } = await supabaseAdmin().storage.from(DOCUMENTS_BUCKET).createSignedUrl(doc.storagePath, 60);
    if (error || !data?.signedUrl) return { ok: false, error: "The document couldn't be opened. Try again." };
    await audit("retailer_document.opened", { actorId: user.id, entityType: "RetailerDocument", entityId: id });
    return { ok: true, id, url: data.signedUrl };
  } catch {
    return { ok: false, error: "The document couldn't be opened. Try again." };
  }
}

/** Delete a document for good. The order form will ask that retailer for it again. Admin only. */
export async function removeRetailerDocument(id: string): Promise<{ ok: true; id: string } | Fail> {
  const user = await requireUser();
  if (!isAdmin(user)) return { ok: false, error: "Only an admin can remove a document." };
  try {
    const doc = await prisma.retailerDocument.findUnique({ where: { id } });
    if (!doc) return { ok: false, error: "That document is no longer on file." };
    const { error } = await supabaseAdmin().storage.from(DOCUMENTS_BUCKET).remove([doc.storagePath]);
    if (error) return { ok: false, error: "The file couldn't be deleted, so nothing was removed. Try again." };
    await prisma.retailerDocument.delete({ where: { id } });
    await audit("retailer_document.removed", { actorId: user.id, entityType: "RetailerDocument", entityId: id, diff: { kind: doc.kind } });
    if (doc.prospectId) revalidatePath(`/prospects/${doc.prospectId}`);
    revalidatePath("/order-requests");
    return { ok: true, id };
  } catch {
    return { ok: false, error: "The document couldn't be removed. Try again." };
  }
}
