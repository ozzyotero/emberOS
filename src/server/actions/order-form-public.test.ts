import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Map([["x-forwarded-for", "203.0.113.9, 10.0.0.1"]]) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ checkRate: vi.fn(async () => ({ success: true })) }));
vi.mock("@/server/notifications/push", () => ({ sendPushToUser: vi.fn(async () => ({ sent: 0, removed: 0 })) }));
vi.mock("@/server/retailer-documents", () => ({ ensureDeviceHash: async () => "devhash" }));
vi.mock("@/server/price-list", async () => {
  const { DEFAULT_PRICE_LIST } = await import("@/lib/outreach/price-list");
  return { loadPriceList: async () => DEFAULT_PRICE_LIST };
});
const db = vi.hoisted(() => ({
  orderFormLink: { findUnique: vi.fn() },
  orderRequest: { create: vi.fn() },
  newsletterSubscriber: { upsert: vi.fn() },
  prospectActivity: { create: vi.fn() },
  user: { findMany: vi.fn() },
  retailerDocument: { updateMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));

import { checkRate } from "@/lib/rate-limit";
import { submitOrderRequest } from "./order-form-public";

const form = {
  code: "abc2345",
  businessName: "Sabor Lounge",
  contactName: "Maria Perez",
  phone: "305-555-0100",
  email: "maria@example.com",
  street: "1 Main St",
  street2: "",
  city: "Miami",
  state: "FL",
  zipCode: "33101",
  paymentMethod: "check",
  bestTime: "afternoon",
  notes: "",
  newsletter: true,
  items: [
    { name: "Maduro", unit: "box", qty: 2 },
    { name: "Habano", unit: "single", qty: 5 },
  ],
  company2: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  db.orderFormLink.findUnique.mockResolvedValue({ prospectId: "p1" });
  db.orderRequest.create.mockResolvedValue({ id: "o1" });
  db.newsletterSubscriber.upsert.mockResolvedValue({});
  db.prospectActivity.create.mockResolvedValue({});
  db.user.findMany.mockResolvedValue([{ id: "u1" }]);
  db.retailerDocument.updateMany.mockResolvedValue({ count: 0 });
});

describe("submitOrderRequest", () => {
  it("saves the order at our prices, the newsletter sign-up and a note on the prospect", async () => {
    const r = await submitOrderRequest({ ...form, total: 1, items: [...form.items, { name: "Fake", unit: "box", qty: 3 }] });
    expect(r).toEqual({ ok: true, total: 170, lines: ["2 boxes of 10, Maduro", "5 single, Habano"] });
    const saved = db.orderRequest.create.mock.calls[0][0].data;
    expect(saved).toMatchObject({ prospectId: "p1", total: 170, newsletter: true, paymentMethod: "check", state: "FL" });
    expect(saved.items).toHaveLength(2);
    expect(saved.deviceHash).toBe("devhash");
    // Documents this browser uploaded earlier are moved onto the account.
    expect(db.retailerDocument.updateMany.mock.calls[0][0]).toEqual({
      where: { deviceHash: "devhash", prospectId: null },
      data: { prospectId: "p1" },
    });
    expect(db.newsletterSubscriber.upsert.mock.calls[0][0].where).toEqual({ email: "maria@example.com" });
    expect(db.prospectActivity.create.mock.calls[0][0].data.summary).toBe("Order request from the order form: $170.00");
    expect(checkRate).toHaveBeenCalledWith("order-form", "203.0.113.9", 8, "1 h");
  });

  it("saves an order with no code and no newsletter", async () => {
    const r = await submitOrderRequest({ ...form, code: null, newsletter: false, email: "" });
    expect(r.ok).toBe(true);
    expect(db.orderFormLink.findUnique).not.toHaveBeenCalled();
    expect(db.orderRequest.create.mock.calls[0][0].data.prospectId).toBeNull();
    expect(db.newsletterSubscriber.upsert).not.toHaveBeenCalled();
    expect(db.prospectActivity.create).not.toHaveBeenCalled();
    expect(db.retailerDocument.updateMany).not.toHaveBeenCalled();
  });

  it("saves nothing for a bot, a bad form, an empty order or cash", async () => {
    expect((await submitOrderRequest({ ...form, company2: "http://spam" })).ok).toBe(true);
    expect(await submitOrderRequest({ ...form, phone: "123" })).toEqual({ ok: false, error: "Add a phone number with the area code." });
    expect((await submitOrderRequest({ ...form, items: [] })).ok).toBe(false);
    expect((await submitOrderRequest({ ...form, paymentMethod: "cash" })).ok).toBe(false);
    expect(db.orderRequest.create).not.toHaveBeenCalled();
    expect(db.newsletterSubscriber.upsert).not.toHaveBeenCalled();
  });

  it("stops when the connection has sent too many", async () => {
    vi.mocked(checkRate).mockResolvedValueOnce({ success: false } as never);
    expect((await submitOrderRequest(form)).ok).toBe(false);
    expect(db.orderRequest.create).not.toHaveBeenCalled();
  });

  it("gives a plain answer when the database fails", async () => {
    db.orderRequest.create.mockRejectedValueOnce(new Error("relation does not exist"));
    const r = await submitOrderRequest(form);
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.error).not.toContain("relation");
  });
});
