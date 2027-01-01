import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/auth", () => ({ requireUser: async () => ({ id: "u1", role: "ADMIN" }) }));
vi.mock("@/server/audit", () => ({ audit: vi.fn() }));
vi.mock("@/server/ai/inventory-text", () => ({ readInventoryTextAI: vi.fn(), transcribeInventoryAudio: vi.fn() }));
const tx = vi.hoisted(() => ({
  inventoryItem: { updateMany: vi.fn(), findMany: vi.fn() },
  inventoryAdjustment: { create: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { ...tx, $transaction: async (fn: (t: typeof tx) => Promise<void>) => fn(tx) },
}));

import { readInventoryTextAI } from "@/server/ai/inventory-text";
import { applyInventoryChanges, readInventoryText } from "./inventory-text";

beforeEach(() => {
  vi.clearAllMocks();
  tx.inventoryItem.updateMany.mockResolvedValue({ count: 1 });
  tx.inventoryAdjustment.create.mockResolvedValue({});
  tx.inventoryItem.findMany.mockResolvedValue([
    { id: "a", sku: "EC-MAD-BOX-10", productName: "Maduro Box", packagingType: "BOX", unitsPerPackage: 10, packagesOnHand: 240 },
  ]);
});

describe("readInventoryText", () => {
  it("proposes changes and saves nothing", async () => {
    vi.mocked(readInventoryTextAI).mockResolvedValue({
      ok: true,
      ai: { changes: [{ sku: "EC-MAD-BOX-10", mode: "add", packages: 20, reason: "PURCHASE", quote: "got 20" }], unclear: [] },
    });
    const r = await readInventoryText("got 20 boxes of maduro");
    expect(r).toMatchObject({ ok: true, changes: [{ itemId: "a", before: 240, after: 260 }] });
    expect(tx.inventoryItem.updateMany).not.toHaveBeenCalled();
    expect(tx.inventoryAdjustment.create).not.toHaveBeenCalled();
  });

  it("refuses empty or huge text without calling the AI", async () => {
    expect((await readInventoryText("  ")).ok).toBe(false);
    expect((await readInventoryText("x".repeat(4001))).ok).toBe(false);
    expect((await readInventoryText(42)).ok).toBe(false);
    expect(readInventoryTextAI).not.toHaveBeenCalled();
  });
});

describe("applyInventoryChanges", () => {
  const change = { itemId: "a", before: 240, after: 260, reason: "PURCHASE", quote: "got 20" };

  it("moves the count only from what was seen and logs the adjustment", async () => {
    const r = await applyInventoryChanges({ changes: [change, { itemId: "b", before: 31, after: 28, reason: "PURCHASE" }] });
    expect(r).toMatchObject({ ok: true, count: 2 });
    expect(tx.inventoryItem.updateMany.mock.calls[0][0]).toEqual({
      where: { id: "a", packagesOnHand: 240 },
      data: { packagesOnHand: 260 },
    });
    expect(tx.inventoryAdjustment.create.mock.calls[0][0].data).toMatchObject({
      inventoryItemId: "a",
      packagesDelta: 20,
      reason: "PURCHASE",
      createdById: "u1",
    });
    // A "received stock" reason on a drop becomes a correction.
    expect(tx.inventoryAdjustment.create.mock.calls[1][0].data).toMatchObject({ packagesDelta: -3, reason: "CORRECTION" });
  });

  it("saves nothing when stock moved in the meantime", async () => {
    tx.inventoryItem.updateMany.mockResolvedValueOnce({ count: 0 });
    const r = await applyInventoryChanges({ changes: [change] });
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.error).toMatch(/nothing was saved/);
    expect(tx.inventoryAdjustment.create).not.toHaveBeenCalled();
  });

  it("refuses bad input, no-ops and a SKU listed twice", async () => {
    expect((await applyInventoryChanges({ changes: [{ ...change, after: -5 }] })).ok).toBe(false);
    expect((await applyInventoryChanges({ changes: [{ ...change, after: 240 }] })).ok).toBe(false);
    expect((await applyInventoryChanges({ changes: [change, { ...change, after: 250 }] })).ok).toBe(false);
    expect(tx.inventoryItem.updateMany).not.toHaveBeenCalled();
  });
});
