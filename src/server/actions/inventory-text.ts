"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth";
import { audit } from "@/server/audit";
import {
  ApplySchema,
  INVENTORY_TEXT_MAX,
  REASON_LABEL,
  resolveChanges,
  safeReason,
  type ProposedChange,
  type StockItem,
} from "@/lib/inventory-text";
import { readInventoryTextAI, transcribeInventoryAudio } from "@/server/ai/inventory-text";

type Fail = { ok: false; error: string };

async function loadStock(): Promise<StockItem[]> {
  return prisma.inventoryItem.findMany({
    where: { status: { not: "DISCONTINUED" } },
    orderBy: { productName: "asc" },
    select: { id: true, sku: true, productName: true, packagingType: true, unitsPerPackage: true, packagesOnHand: true },
  });
}

/** Read the text and say what would change. Saves nothing. */
export async function readInventoryText(
  text: unknown,
): Promise<{ ok: true; changes: ProposedChange[]; unclear: string[] } | Fail> {
  await requireUser();
  const note = typeof text === "string" ? text.trim() : "";
  if (note.length < 3) return { ok: false, error: "Type, paste or dictate the inventory update first." };
  if (note.length > INVENTORY_TEXT_MAX) {
    return { ok: false, error: `That's too long (${note.length} characters). Keep it under ${INVENTORY_TEXT_MAX}.` };
  }
  const items = await loadStock();
  if (items.length === 0) return { ok: false, error: "There are no SKUs yet. Add one first." };
  const r = await readInventoryTextAI(note, items);
  if (!r.ok) return r;
  return { ok: true, ...resolveChanges(items, r.ai) };
}

/** The mic button: a recording in, its words out. Saves nothing. */
export async function transcribeInventoryNote(formData: FormData): Promise<{ ok: true; text: string } | Fail> {
  await requireUser();
  const audio = formData.get("audio");
  if (!(audio instanceof File) || audio.size === 0) return { ok: false, error: "No audio received. Try again." };
  if (audio.size > 9_000_000) return { ok: false, error: "That recording is too long. Keep it under a couple of minutes." };
  const items = await loadStock();
  return transcribeInventoryAudio(audio, items.map((i) => i.productName));
}

/**
 * Save the changes the rep approved. All of them or none: if any SKU's stock
 * moved since the text was read, nothing is saved and they are asked to read
 * it again.
 */
export async function applyInventoryChanges(input: unknown): Promise<{ ok: true; id: string; count: number } | Fail> {
  const user = await requireUser();
  const parsed = ApplySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Those changes weren't valid. Read the text again." };
  const wanted = parsed.data.changes.filter((c) => c.after !== c.before);
  if (wanted.length === 0) return { ok: false, error: "Nothing to change." };
  if (new Set(wanted.map((c) => c.itemId)).size !== wanted.length) {
    return { ok: false, error: "A SKU is listed twice. Read the text again." };
  }

  try {
    await prisma.$transaction(async (tx) => {
      for (const c of wanted) {
        const delta = c.after - c.before;
        // Only moves the number if it is still what the rep saw.
        const moved = await tx.inventoryItem.updateMany({
          where: { id: c.itemId, packagesOnHand: c.before },
          data: { packagesOnHand: c.after },
        });
        if (moved.count !== 1) throw new Error("STALE");
        await tx.inventoryAdjustment.create({
          data: {
            inventoryItemId: c.itemId,
            packagesDelta: delta,
            reason: safeReason(c.reason, delta),
            notes: `From a pasted or spoken update${c.quote ? `: "${c.quote}"` : ""}`,
            createdById: user.id,
          },
        });
      }
    });
  } catch (e) {
    if (e instanceof Error && e.message === "STALE") {
      return { ok: false, error: "Stock changed while you were looking at this, so nothing was saved. Read the text again." };
    }
    return { ok: false, error: "The changes couldn't be saved. Nothing was changed." };
  }

  await audit("inventory.text_update", {
    actorId: user.id,
    entityType: "InventoryItem",
    diff: wanted.map((c) => ({ itemId: c.itemId, before: c.before, after: c.after, reason: REASON_LABEL[c.reason] })),
  });
  revalidatePath("/inventory");
  for (const c of wanted) revalidatePath(`/inventory/${c.itemId}`);
  return { ok: true, id: wanted[0].itemId, count: wanted.length };
}
