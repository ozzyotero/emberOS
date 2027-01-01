import { describe, expect, it } from "vitest";
import { ApplySchema, AiChangesSchema, reasonFor, resolveChanges, safeReason, stockSheet, type StockItem } from "./inventory-text";

const items: StockItem[] = [
  { id: "a", sku: "EC-MAD-BOX-10", productName: "Maduro Box", packagingType: "BOX", unitsPerPackage: 10, packagesOnHand: 240 },
  { id: "b", sku: "EC-HAB-5PK", productName: "Habano 5-Pack", packagingType: "FIVE_PACK", unitsPerPackage: 5, packagesOnHand: 31 },
];
const ai = (changes: unknown[], unclear: string[] = []) => AiChangesSchema.parse({ changes, unclear });

describe("resolveChanges", () => {
  it("adds, removes and sets against the stock on hand", () => {
    const r = resolveChanges(
      items,
      ai([
        { sku: "EC-MAD-BOX-10", mode: "add", packages: 20, reason: "PURCHASE", quote: "received 20 boxes of Maduro" },
        { sku: "ec-hab-5pk", mode: "set", packages: 28, reason: "SALE", quote: "we have 28 Habano 5-packs" },
      ]),
    );
    expect(r.unclear).toEqual([]);
    expect(r.changes.map((c) => [c.itemId, c.before, c.after, c.reason])).toEqual([
      ["a", 240, 260, "PURCHASE"],
      ["b", 31, 28, "CORRECTION"],
    ]);
  });

  it("rolls several lines for one SKU into one change", () => {
    const r = resolveChanges(
      items,
      ai([
        { sku: "EC-MAD-BOX-10", mode: "add", packages: 10, reason: "PURCHASE", quote: "got 10" },
        { sku: "EC-MAD-BOX-10", mode: "remove", packages: 3, reason: "SAMPLE", quote: "gave 3" },
      ]),
    );
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]).toMatchObject({ before: 240, after: 247, reason: "CORRECTION", quote: "got 10 / gave 3" });
  });

  it("never uses an unknown SKU, a fraction, a negative or a change below zero", () => {
    const r = resolveChanges(
      items,
      ai(
        [
          { sku: "MADE-UP", mode: "add", packages: 5, quote: "5 Toro Gordo" },
          { sku: "EC-MAD-BOX-10", mode: "add", packages: 2.5, quote: "two and a half boxes" },
          { sku: "EC-MAD-BOX-10", mode: "remove", packages: -4 },
          { sku: "EC-HAB-5PK", mode: "remove", packages: 40, quote: "sold 40 Habano" },
          { sku: "EC-HAB-5PK", mode: "add", packages: 0 },
        ],
        ["price went up"],
      ),
    );
    expect(r.changes).toEqual([]);
    expect(r.unclear).toHaveLength(6);
    expect(r.unclear.join(" ")).toContain("below zero (31 on hand)");
  });

  it("says so when a count matches what is already there", () => {
    const r = resolveChanges(items, ai([{ sku: "EC-HAB-5PK", mode: "set", packages: 31 }]));
    expect(r.changes).toEqual([]);
    expect(r.unclear).toEqual(["Habano 5-Pack: already at 31, nothing to change."]);
  });

  it("allows setting a count to zero", () => {
    const r = resolveChanges(items, ai([{ sku: "EC-HAB-5PK", mode: "set", packages: 0 }]));
    expect(r.changes[0]).toMatchObject({ after: 0, reason: "CORRECTION" });
  });
});

describe("reasons", () => {
  it("fits the reason to the direction", () => {
    expect(reasonFor("add", "purchase")).toBe("PURCHASE");
    expect(reasonFor("add", "SALE")).toBe("PURCHASE");
    expect(reasonFor("remove", "SAMPLE")).toBe("SAMPLE");
    expect(reasonFor("remove", "PURCHASE")).toBe("CORRECTION");
    expect(reasonFor("remove", null)).toBe("CORRECTION");
    expect(reasonFor("set", "SALE")).toBe("CORRECTION");
    expect(safeReason("SALE", 5)).toBe("CORRECTION");
    expect(safeReason("SALE", -5)).toBe("SALE");
    expect(safeReason("PURCHASE", -5)).toBe("CORRECTION");
  });
});

describe("what is sent to apply", () => {
  it("accepts whole, non-negative counts only", () => {
    const row = { itemId: "a", before: 240, after: 260, reason: "PURCHASE" };
    expect(ApplySchema.safeParse({ changes: [row] }).success).toBe(true);
    expect(ApplySchema.safeParse({ changes: [] }).success).toBe(false);
    expect(ApplySchema.safeParse({ changes: [{ ...row, after: -1 }] }).success).toBe(false);
    expect(ApplySchema.safeParse({ changes: [{ ...row, after: 1.5 }] }).success).toBe(false);
    expect(ApplySchema.safeParse({ changes: [{ ...row, reason: "THEFT" }] }).success).toBe(false);
  });
});

describe("stockSheet", () => {
  it("lists each SKU with its packaging and count", () => {
    expect(stockSheet(items).split("\n")).toEqual([
      "EC-MAD-BOX-10 | Maduro Box | box of 10 cigars | 240 on hand",
      "EC-HAB-5PK | Habano 5-Pack | five pack of 5 cigars | 31 on hand",
    ]);
  });
});
