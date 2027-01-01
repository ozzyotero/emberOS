import { describe, expect, it } from "vitest";
import { DEFAULT_PRICE_LIST } from "./outreach/price-list";
import {
  OrderSubmissionSchema,
  isOrderCode,
  lineText,
  newOrderCode,
  orderFormEmail,
  orderFormPath,
  orderFormText,
  orderProblem,
  orderSkus,
  PAYMENT_METHODS,
  priceOrder,
  stateCode,
  subscribersCsv,
} from "./order-form";

const P = DEFAULT_PRICE_LIST;
const base = {
  businessName: "Sabor Lounge",
  contactName: "Maria Perez",
  phone: "(305) 555-0100",
  email: "",
  street: "1 Main St",
  city: "Miami",
  state: "FL",
  zipCode: "33101",
  paymentMethod: "check",
  bestTime: "morning",
  items: [{ name: "Maduro", unit: "box", qty: 2 }],
};
const parse = (over: Record<string, unknown> = {}) => OrderSubmissionSchema.safeParse({ ...base, ...over });

describe("what can be ordered", () => {
  it("offers every cigar by the box and by the single", () => {
    const skus = orderSkus(P);
    expect(skus).toHaveLength(6);
    expect(skus[0]).toMatchObject({ name: "Maduro", unit: "box", label: "Box of 10", price: 68 });
    expect(skus[1]).toMatchObject({ name: "Maduro", unit: "single", price: 6.8 });
  });

  it("prices from the price list and ignores anything else", () => {
    const r = priceOrder(P, [
      { name: "Maduro", unit: "box", qty: 2 },
      { name: "Habano", unit: "single", qty: 3 },
      { name: "Connecticut", unit: "box", qty: 0 },
      { name: "Made Up", unit: "box", qty: 9 },
      { name: "Maduro", unit: "box", qty: -4 },
      { name: "Habano", unit: "single", qty: 1.5 },
    ]);
    expect(r.lines.map((l) => [l.name, l.unit, l.qty, l.lineTotal])).toEqual([
      ["Maduro", "box", 2, 136],
      ["Habano", "single", 3, 20.4],
    ]);
    expect(r.total).toBe(156.4);
  });

  it("adds up cents without drift", () => {
    expect(priceOrder(P, [{ name: "Maduro", unit: "single", qty: 3 }]).total).toBe(20.4);
    expect(priceOrder(P, [{ name: "Maduro", unit: "single", qty: 7 }]).total).toBe(47.6);
  });

  it("words a line", () => {
    expect(lineText({ name: "Maduro", unit: "box", qty: 1 }, 10)).toBe("1 box of 10, Maduro");
    expect(lineText({ name: "Maduro", unit: "box", qty: 2 })).toBe("2 boxes, Maduro");
    expect(lineText({ name: "Habano", unit: "single", qty: 5 })).toBe("5 single, Habano");
  });
});

describe("payment", () => {
  it("takes check or credit card, never cash", () => {
    expect(PAYMENT_METHODS.map((m) => m.key)).toEqual(["check", "card"]);
    expect(parse({ paymentMethod: "cash" }).success).toBe(false);
    expect(parse({ paymentMethod: "card", state: "GA" }).success).toBe(true);
  });
});

describe("the submitted form", () => {
  it("accepts a complete order", () => {
    const d = parse();
    expect(d.success).toBe(true);
    expect(d.success && orderProblem(d.data, P)).toBeNull();
  });

  it("needs a real phone, state and ZIP", () => {
    expect(parse({ phone: "555-0100" }).success).toBe(false);
    expect(parse({ state: "Florida" }).success).toBe(false);
    expect(parse({ zipCode: "3310" }).success).toBe(false);
    expect(parse({ zipCode: "33101-1234" }).success).toBe(true);
    expect(parse({ businessName: "  " }).success).toBe(false);
    expect(parse({ email: "not-an-email" }).success).toBe(false);
    expect(parse({ paymentMethod: "crypto" }).success).toBe(false);
  });

  it("needs an email to join the newsletter", () => {
    const no = parse({ newsletter: true });
    expect(no.success && orderProblem(no.data, P)).toMatch(/email/);
    const yes = parse({ newsletter: true, email: "Maria@Example.com" });
    expect(yes.success && yes.data.email).toBe("maria@example.com");
    expect(yes.success && orderProblem(yes.data, P)).toBeNull();
  });

  it("needs at least one cigar and respects a minimum order", () => {
    const empty = parse({ items: [] });
    expect(empty.success && orderProblem(empty.data, P)).toMatch(/at least one/);
    const d = parse();
    expect(d.success && orderProblem(d.data, { ...P, minimumOrder: 300 })).toMatch(/minimum order is \$300\.00/);
  });
});

describe("links and messages", () => {
  it("makes short codes that are easy to read", () => {
    const codes = new Set(Array.from({ length: 200 }, newOrderCode));
    expect(codes.size).toBe(200);
    for (const c of codes) expect(isOrderCode(c)).toBe(true);
    expect(isOrderCode("abc")).toBe(false);
    expect(isOrderCode("abcdefi")).toBe(false); // i, l, o, 0, 1 are never used
    expect(orderFormPath("abc2345")).toBe("/order/abc2345");
    expect(orderFormPath()).toBe("/order");
  });

  it("writes a short text with the link", () => {
    const t = orderFormText({ greetingName: "Maria", url: "https://x.test/order/abc2345" });
    expect(t).toContain("Hey Maria,");
    expect(t).toContain("https://x.test/order/abc2345");
    expect(t.length).toBeLessThan(160);
    expect(orderFormText({ greetingName: " ", url: "u" })).toMatch(/^Hey, it's/);
  });

  it("writes an email with the link, an opt-out and the postal address", () => {
    const m = orderFormEmail({ greetingName: "", url: "https://x.test/order" });
    expect(m.text).toContain("Hey there,");
    expect(m.text).toContain("https://x.test/order");
    expect(m.text).toContain("I won't write again");
    expect(m.text).toContain("Miami, FL 33185");
  });

  it("reads states the way they were typed", () => {
    expect(stateCode("Florida")).toBe("FL");
    expect(stateCode(" fl ")).toBe("FL");
    expect(stateCode("Narnia")).toBe("");
    expect(stateCode(null)).toBe("");
  });

  it("exports the newsletter list safely", () => {
    const csv = subscribersCsv([
      { email: "a@b.com", name: 'Al "Big" Jones', businessName: "Smoke, Inc", state: "FL", consentAt: "2027-01-01T10:00:00.000Z" },
      { email: "c@d.com", name: "=SUM(A1)", businessName: null, state: null, consentAt: "2027-01-02T10:00:00.000Z" },
    ]);
    expect(csv.split("\n")).toEqual([
      "email,name,business,state,subscribed",
      'a@b.com,"Al ""Big"" Jones","Smoke, Inc",FL,2027-01-01',
      "c@d.com,'=SUM(A1),,,2027-01-02",
    ]);
  });
});
