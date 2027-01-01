import { z } from "zod";
import { BRAND } from "./outreach/brand";
import { PRICE_LIST_OPT_OUT, money, type PriceList } from "./outreach/price-list";

/**
 * The public order form: what a retailer can pick, what they must fill in,
 * and the text and email used to send them the link. Prices always come from
 * the saved price list and are worked out on the server.
 */

/** Check or credit card, in every state. Cash is not accepted. */
export const PAYMENT_METHODS = [
  { key: "check", label: "Check" },
  { key: "card", label: "Credit card" },
] as const;
export type PaymentKey = (typeof PAYMENT_METHODS)[number]["key"];

export const paymentLabel = (key: string) => PAYMENT_METHODS.find((m) => m.key === key)?.label ?? key;

export const BEST_TIMES = [
  { key: "morning", label: "Morning", hint: "9 to 12" },
  { key: "afternoon", label: "Afternoon", hint: "12 to 5" },
  { key: "evening", label: "Evening", hint: "5 to 8" },
  { key: "anytime", label: "Anytime", hint: "" },
] as const;
export const bestTimeLabel = (key: string) => BEST_TIMES.find((t) => t.key === key)?.label ?? key;

export const US_STATES: [string, string][] = [
  ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"],
  ["CO", "Colorado"], ["CT", "Connecticut"], ["DE", "Delaware"], ["DC", "District of Columbia"],
  ["FL", "Florida"], ["GA", "Georgia"], ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"],
  ["IN", "Indiana"], ["IA", "Iowa"], ["KS", "Kansas"], ["KY", "Kentucky"], ["LA", "Louisiana"],
  ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"], ["MN", "Minnesota"],
  ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"], ["NV", "Nevada"],
  ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"], ["NY", "New York"],
  ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"], ["OR", "Oregon"],
  ["PA", "Pennsylvania"], ["PR", "Puerto Rico"], ["RI", "Rhode Island"], ["SC", "South Carolina"],
  ["SD", "South Dakota"], ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"],
  ["VA", "Virginia"], ["WA", "Washington"], ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"],
];

/** "Florida", "fl" or "FL" to "FL". Empty when we can't tell. */
export function stateCode(value: string | null | undefined): string {
  const v = (value ?? "").trim().toLowerCase();
  if (!v) return "";
  const hit = US_STATES.find(([code, name]) => code.toLowerCase() === v || name.toLowerCase() === v);
  return hit ? hit[0] : "";
}

export const ORDER_UNITS = ["box", "single"] as const;
export type OrderUnit = (typeof ORDER_UNITS)[number];

export type OrderSku = { name: string; unit: OrderUnit; label: string; price: number };

/** Everything a retailer can order: each cigar by the box and by the single. */
export function orderSkus(p: PriceList): OrderSku[] {
  return p.items.flatMap((i) => [
    { name: i.name, unit: "box" as const, label: `Box of ${p.boxSize}`, price: i.box },
    { name: i.name, unit: "single" as const, label: "Single cigar", price: i.single },
  ]);
}

export const skuKey = (name: string, unit: OrderUnit) => `${name}|${unit}`;

export const MAX_QTY = 500;

export type OrderLine = { name: string; unit: OrderUnit; qty: number; unitPrice: number; lineTotal: number };

const cents = (v: number) => Math.round(v * 100);

/**
 * Price the picked quantities against the price list. Anything not on the
 * list, or with no quantity, is dropped. The same cigar and unit sent twice
 * is added together.
 */
export function priceOrder(
  p: PriceList,
  picked: { name: string; unit: string; qty: number }[],
): { lines: OrderLine[]; total: number } {
  const lines: OrderLine[] = [];
  for (const sku of orderSkus(p)) {
    const qty = picked
      .filter((x) => x.name === sku.name && x.unit === sku.unit && Number.isInteger(x.qty) && x.qty > 0)
      .reduce((sum, x) => sum + x.qty, 0);
    if (qty <= 0) continue;
    const q = Math.min(qty, MAX_QTY);
    lines.push({ name: sku.name, unit: sku.unit, qty: q, unitPrice: sku.price, lineTotal: cents(sku.price) * q / 100 });
  }
  const total = lines.reduce((sum, l) => sum + cents(l.lineTotal), 0) / 100;
  return { lines, total };
}

/** "2 boxes of Maduro" / "5 single Habano". */
export function lineText(l: Pick<OrderLine, "name" | "unit" | "qty">, boxSize?: number): string {
  if (l.unit === "box") return `${l.qty} ${l.qty === 1 ? "box" : "boxes"}${boxSize ? ` of ${boxSize}` : ""}, ${l.name}`;
  return `${l.qty} single, ${l.name}`;
}

/** Stored order lines, read back safely. */
export function readOrderLines(value: unknown): OrderLine[] {
  const r = z
    .array(
      z.object({
        name: z.string(),
        unit: z.enum(ORDER_UNITS),
        qty: z.number(),
        unitPrice: z.number(),
        lineTotal: z.number(),
      }),
    )
    .safeParse(value);
  return r.success ? r.data : [];
}

const text = (max: number) => z.string().trim().min(1).max(max);
const phoneDigits = (v: string) => v.replace(/\D/g, "");

export const OrderSubmissionSchema = z.object({
  code: z.string().trim().max(32).optional().nullable(),
  businessName: text(120),
  contactName: text(80),
  phone: z
    .string()
    .trim()
    .max(30)
    .refine((v) => phoneDigits(v).length >= 10 && phoneDigits(v).length <= 15),
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email().max(160)]).default(""),
  street: text(160),
  street2: z.string().trim().max(80).default(""),
  city: text(80),
  state: z.string().refine((v) => US_STATES.some(([code]) => code === v)),
  zipCode: z.string().trim().regex(/^\d{5}(-\d{4})?$/),
  paymentMethod: z.enum(["check", "card"]),
  bestTime: z.enum(["morning", "afternoon", "evening", "anytime"]),
  notes: z.string().trim().max(600).default(""),
  newsletter: z.boolean().default(false),
  items: z
    .array(z.object({ name: z.string().max(60), unit: z.enum(ORDER_UNITS), qty: z.number().int().min(0).max(MAX_QTY) }))
    .max(40),
  /** Hidden field. A person never fills it in; a bot usually does. */
  company2: z.string().max(200).default(""),
});
export type OrderSubmission = z.infer<typeof OrderSubmissionSchema>;

/** The first thing wrong with a submission, in plain words, or null. */
export function orderProblem(input: OrderSubmission, p: PriceList): string | null {
  if (input.newsletter && !input.email) return "Add your email so we can send you the newsletter.";
  const { lines, total } = priceOrder(p, input.items);
  if (lines.length === 0) return "Pick at least one cigar to order.";
  if (p.minimumOrder != null && total < p.minimumOrder) {
    return `The minimum order is ${money(p.minimumOrder)}. Yours comes to ${money(total)}.`;
  }
  return null;
}

// Letters and digits that are hard to mix up when read off a phone.
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const ORDER_CODE_LENGTH = 7;

export function newOrderCode(): string {
  const bytes = new Uint8Array(ORDER_CODE_LENGTH * 2);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) {
    // 248 is the largest multiple of 31 under 256; skipping the rest keeps every letter equally likely.
    if (b < 248 && out.length < ORDER_CODE_LENGTH) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  }
  return out.length === ORDER_CODE_LENGTH ? out : newOrderCode();
}

export const isOrderCode = (v: string) => new RegExp(`^[${CODE_ALPHABET}]{${ORDER_CODE_LENGTH}}$`).test(v);

export const orderFormPath = (code?: string | null) => (code ? `/order/${code}` : "/order");

/** The text message that carries the link. Short on purpose. */
export function orderFormText(input: { greetingName: string; url: string }): string {
  const name = input.greetingName.replace(/\s+/g, " ").trim();
  return `Hey${name ? ` ${name}` : ""}, it's ${BRAND.sender.firstName} from Heaven's Leaf Cigars. Here's our order form whenever you're ready: ${input.url}`;
}

export const ORDER_FORM_SUBJECT = "Heaven's Leaf order form";

/** The email that carries the link, with the opt-out and postal address every email needs. */
export function orderFormEmail(input: { greetingName: string; url: string }): { subject: string; text: string } {
  const name = input.greetingName.replace(/\s+/g, " ").trim() || "there";
  const s = BRAND.sender;
  const site = BRAND.website.replace(/^https?:\/\//, "");
  const body = [
    `Hey ${name},`,
    `Here's our order form for the ${BRAND.line.name} collection. It takes about a minute on your phone:`,
    input.url,
    "Pick the cigars and quantities you want, tell us where to ship and the best time to reach you, and I'll follow up to confirm everything and sort out payment.",
    "God bless,",
    [s.name, `${s.title} | Heaven's Leaf Cigars Co.`, s.phone, s.email, site].join("\n"),
    BRAND.tagline,
    PRICE_LIST_OPT_OUT,
    BRAND.postalAddress.join("\n"),
  ].join("\n\n");
  return { subject: ORDER_FORM_SUBJECT, text: body };
}

/** Rows for the newsletter export. Commas and quotes are escaped; a leading = + - @ is defused for spreadsheets. */
export function subscribersCsv(
  rows: { email: string; name: string | null; businessName: string | null; state: string | null; consentAt: string }[],
): string {
  const cell = (v: string | null) => {
    let s = v ?? "";
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    "email,name,business,state,subscribed",
    ...rows.map((r) => [r.email, r.name, r.businessName, r.state, r.consentAt.slice(0, 10)].map(cell).join(",")),
  ].join("\n");
}
