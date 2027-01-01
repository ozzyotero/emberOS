import { z } from "zod";

/**
 * Inventory updates from pasted, typed or spoken text. The AI only proposes
 * changes; everything here checks them against the real SKUs, and nothing is
 * saved until a person has looked at the list and pressed Apply.
 */

export const INVENTORY_TEXT_MAX = 4000;

export const REASONS = ["PURCHASE", "SALE", "SAMPLE", "DAMAGE", "EVENT", "RETURN", "CORRECTION", "TRANSFER"] as const;
export type Reason = (typeof REASONS)[number];

export const REASON_LABEL: Record<Reason, string> = {
  PURCHASE: "Received stock",
  SALE: "Sold",
  SAMPLE: "Samples",
  DAMAGE: "Damaged",
  EVENT: "Event",
  RETURN: "Returned to us",
  CORRECTION: "Count correction",
  TRANSFER: "Moved",
};

export type StockItem = {
  id: string;
  sku: string;
  productName: string;
  packagingType: string;
  unitsPerPackage: number;
  packagesOnHand: number;
};

/** What the AI is asked to return. Read loosely, then checked line by line. */
export const AiChangesSchema = z.object({
  changes: z
    .array(
      z.object({
        sku: z.string(),
        mode: z.enum(["set", "add", "remove"]),
        packages: z.number(),
        reason: z.string().optional().nullable(),
        quote: z.string().optional().nullable(),
      }),
    )
    .max(60)
    .default([]),
  unclear: z.array(z.string()).max(40).default([]),
});
export type AiChanges = z.infer<typeof AiChangesSchema>;

export type ProposedChange = {
  itemId: string;
  sku: string;
  productName: string;
  unitsPerPackage: number;
  /** Packages on hand when the text was read. */
  before: number;
  after: number;
  reason: Reason;
  /** The part of the text this came from. */
  quote: string;
};

const ADD_REASONS: Reason[] = ["PURCHASE", "RETURN", "CORRECTION", "TRANSFER"];
const REMOVE_REASONS: Reason[] = ["SALE", "SAMPLE", "DAMAGE", "EVENT", "CORRECTION", "TRANSFER"];

/** The reason that fits the direction of the change, whatever the AI said. */
export function reasonFor(mode: "set" | "add" | "remove", said: string | null | undefined): Reason {
  if (mode === "set") return "CORRECTION";
  const r = (said ?? "").toUpperCase() as Reason;
  const allowed = mode === "add" ? ADD_REASONS : REMOVE_REASONS;
  return allowed.includes(r) ? r : mode === "add" ? "PURCHASE" : "CORRECTION";
}

export const MAX_PACKAGES = 100_000;

/**
 * Turn the AI's answer into changes against real SKUs. Anything that doesn't
 * name a real SKU, isn't a whole number, or would take stock below zero goes
 * to the "couldn't use" list instead. Several lines for one SKU are applied
 * in order and shown as one change.
 */
export function resolveChanges(
  items: StockItem[],
  ai: AiChanges,
): { changes: ProposedChange[]; unclear: string[] } {
  const bySku = new Map(items.map((i) => [i.sku.toLowerCase(), i]));
  const out = new Map<string, ProposedChange>();
  const unclear = ai.unclear.map((u) => u.trim()).filter(Boolean);

  for (const c of ai.changes) {
    const quote = (c.quote ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    const item = bySku.get(c.sku.trim().toLowerCase());
    if (!item) {
      unclear.push(quote || `Unknown item "${c.sku}"`);
      continue;
    }
    if (!Number.isInteger(c.packages) || c.packages < 0 || c.packages > MAX_PACKAGES || (c.mode !== "set" && c.packages === 0)) {
      unclear.push(`${quote || item.productName}: the quantity wasn't a whole number of packages.`);
      continue;
    }
    const prev = out.get(item.id);
    const current = prev?.after ?? item.packagesOnHand;
    const after = c.mode === "set" ? c.packages : c.mode === "add" ? current + c.packages : current - c.packages;
    if (after < 0) {
      unclear.push(`${quote || item.productName}: that would take ${item.productName} below zero (${current} on hand).`);
      continue;
    }
    if (after > MAX_PACKAGES) {
      unclear.push(`${quote || item.productName}: that number is too large.`);
      continue;
    }
    out.set(item.id, {
      itemId: item.id,
      sku: item.sku,
      productName: item.productName,
      unitsPerPackage: item.unitsPerPackage,
      before: item.packagesOnHand,
      after,
      // One SKU mentioned twice can mix reasons; call that a correction.
      reason: prev ? (prev.reason === reasonFor(c.mode, c.reason) ? prev.reason : "CORRECTION") : reasonFor(c.mode, c.reason),
      quote: prev ? `${prev.quote} / ${quote}`.slice(0, 300) : quote,
    });
  }

  const changes = [...out.values()].filter((c) => c.after !== c.before);
  for (const c of out.values()) {
    if (c.after === c.before) unclear.push(`${c.productName}: already at ${c.before}, nothing to change.`);
  }
  return { changes, unclear: [...new Set(unclear)] };
}

/** What the rep sends back after looking at the list. */
export const ApplySchema = z.object({
  changes: z
    .array(
      z.object({
        itemId: z.string().min(1),
        before: z.number().int().min(0),
        after: z.number().int().min(0).max(MAX_PACKAGES),
        reason: z.enum(REASONS),
        quote: z.string().max(300).default(""),
      }),
    )
    .min(1)
    .max(60),
});

/** A reason that goes the wrong way for the change is turned into a correction. */
export function safeReason(reason: Reason, delta: number): Reason {
  const allowed = delta > 0 ? ADD_REASONS : REMOVE_REASONS;
  return allowed.includes(reason) ? reason : "CORRECTION";
}

export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** The SKU list the AI reads. */
export function stockSheet(items: StockItem[]): string {
  return items
    .map(
      (i) =>
        `${i.sku} | ${i.productName} | ${i.packagingType.toLowerCase().replace(/_/g, " ")} of ${i.unitsPerPackage} cigar${i.unitsPerPackage === 1 ? "" : "s"} | ${i.packagesOnHand} on hand`,
    )
    .join("\n");
}
