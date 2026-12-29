import { z } from "zod";
import { BRAND } from "./brand";

/**
 * The wholesale price list. One copy, edited in Settings, used by the price
 * list email and by any AI draft that is asked to include pricing.
 */

export const PRICE_LIST_KEY = "price-list";

export const PriceListSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(60),
        single: z.number().positive().max(10_000),
        box: z.number().positive().max(100_000),
      }),
    )
    .min(1)
    .max(12),
  boxSize: z.number().int().min(1).max(100),
  retailLow: z.number().positive().max(10_000),
  retailHigh: z.number().positive().max(10_000),
  /** Smallest opening order in dollars. null means no minimum. */
  minimumOrder: z.number().positive().max(1_000_000).nullable(),
  shippingNote: z.string().trim().max(160),
});

export type PriceList = z.infer<typeof PriceListSchema>;

/** Used until a price list is saved in Settings. */
export const DEFAULT_PRICE_LIST: PriceList = {
  items: [
    { name: "Maduro", single: 6.8, box: 68 },
    { name: "Habano", single: 6.8, box: 68 },
    { name: "Connecticut", single: 6.8, box: 68 },
  ],
  boxSize: 10,
  retailLow: 12,
  retailHigh: 14,
  minimumOrder: null,
  shippingNote: "Shipping calculated based on order quantity.",
};

export function parsePriceList(value: unknown): PriceList {
  const r = PriceListSchema.safeParse(value);
  if (!r.success) return DEFAULT_PRICE_LIST;
  const p = r.data;
  return p.retailHigh < p.retailLow ? { ...p, retailHigh: p.retailLow } : p;
}

export const money = (v: number) => `$${v.toFixed(2)}`;
const wholeMoney = (v: number) => (Number.isInteger(v) ? `$${v}` : money(v));

export function retailRange(p: PriceList): string {
  return p.retailHigh > p.retailLow
    ? `${wholeMoney(p.retailLow)}–${wholeMoney(p.retailHigh)}`
    : wholeMoney(p.retailLow);
}

/**
 * Gross retail margin, lowest to highest, in whole percent rounded down so
 * the email never overstates it. Lowest: dearest cigar sold at the low
 * retail price. Highest: cheapest cigar sold at the high retail price.
 */
export function marginRange(p: PriceList): { low: number; high: number } {
  const singles = p.items.map((i) => i.single);
  const pct = (retail: number, cost: number) => Math.max(0, Math.floor(((retail - cost) / retail) * 100));
  const low = pct(p.retailLow, Math.max(...singles));
  const high = pct(Math.max(p.retailHigh, p.retailLow), Math.min(...singles));
  return { low, high: Math.max(low, high) };
}

export function marginText(p: PriceList): string {
  const m = marginRange(p);
  return m.high > m.low ? `${m.low}%–${m.high}%` : `${m.low}%`;
}

export const minimumText = (p: PriceList) =>
  p.minimumOrder == null ? "No minimum order required." : `Minimum opening order: ${wholeMoney(p.minimumOrder)}.`;

/** Pricing lines for an AI draft, only handed over when the rep asks for pricing. */
export function priceListFacts(p: PriceList): string[] {
  const same = p.items.every((i) => i.single === p.items[0].single && i.box === p.items[0].box);
  const prices = same
    ? [`Wholesale: ${money(p.items[0].single)} per cigar, ${money(p.items[0].box)} per box of ${p.boxSize}, the same for all of them.`]
    : p.items.map((i) => `Wholesale, ${i.name}: ${money(i.single)} per cigar, ${money(i.box)} per box of ${p.boxSize}.`);
  return [
    ...prices,
    `Suggested retail: ${retailRange(p)} per cigar, which is a ${marginText(p)} gross margin for the retailer before their other costs.`,
    minimumText(p),
  ];
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const PRICE_LIST_SUBJECT = "Heaven's Leaf wholesale pricing";

/** Opt-out and postal address. Every commercial email has to carry both. */
export const PRICE_LIST_OPT_OUT = "Not interested? Just reply and tell me, and I won't write again.";

/**
 * The after-visit email with the price list. No AI: the wording is fixed and
 * the numbers come from the saved price list, so every copy matches.
 */
export function priceListEmail(input: { greetingName: string; priceList: PriceList }): {
  subject: string;
  text: string;
  html: string;
} {
  const p = input.priceList;
  const name = input.greetingName.replace(/\s+/g, " ").trim() || "there";
  const s = BRAND.sender;
  const site = BRAND.website.replace(/^https?:\/\//, "");
  const collection = `THE ${BRAND.line.name.toUpperCase()} COLLECTION | TORO ${BRAND.line.size.replace(" Toro", "")}`;
  const cigars = BRAND.line.priceListOrder.map((c) => ({ name: c.name, line: c.line }));
  const benefits = [
    `Suggested retail price: ${retailRange(p)} per cigar.`,
    `Potential gross retail margin: ${marginText(p)}, before additional costs.`,
    minimumText(p),
    p.shippingNote,
  ].filter(Boolean);

  const intro = [
    "Thank you so much for your hospitality during my recent visit! I truly enjoyed our conversation, spending time at your cigar lounge, and getting to know more about your business.",
    `I'd love the opportunity to introduce Heaven's Leaf Cigars to your customers and have our ${BRAND.line.name} collection represented in your humidor.`,
  ];
  const outro = [
    "Simply let me know which expressions and quantities you'd like to get started with.",
    "Thank you again for your hospitality. I look forward to building a great relationship together!",
  ];
  const signature = [s.name, `${s.title} | Heaven's Leaf Cigars Co.`, s.phone, s.email, site];

  const text = [
    `Hey ${name},`,
    ...intro,
    [collection, "", ...cigars.map((c) => `- ${c.name}: ${c.line}`)].join("\n"),
    [
      "WHOLESALE PRICING",
      "",
      ...p.items.map((i) => `- ${i.name}: ${money(i.single)} single | ${money(i.box)} box of ${p.boxSize}`),
    ].join("\n"),
    ["RETAILER BENEFITS", "", ...benefits.map((b) => `- ${b}`)].join("\n"),
    ...outro,
    "God bless,",
    signature.join("\n"),
    BRAND.tagline,
    PRICE_LIST_OPT_OUT,
    BRAND.postalAddress.join("\n"),
  ].join("\n\n");

  const cell = "padding:6px 12px;border:1px solid #c9c2b4;";
  const para = (t: string) => `<p style="margin:0 0 14px">${esc(t)}</p>`;
  const html = [
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5">`,
    para(`Hey ${name},`),
    ...intro.map(para),
    `<p style="margin:18px 0 6px"><strong>${esc(collection)}</strong></p>`,
    `<ul style="margin:0 0 14px;padding-left:20px">${cigars
      .map((c) => `<li><strong>${esc(c.name)}:</strong> ${esc(c.line)}</li>`)
      .join("")}</ul>`,
    `<p style="margin:18px 0 6px"><strong>WHOLESALE PRICING</strong></p>`,
    `<table style="border-collapse:collapse;margin:0 0 14px"><thead><tr>` +
      `<th style="${cell}text-align:left">Expression</th><th style="${cell}text-align:right">Single</th><th style="${cell}text-align:right">Box of ${p.boxSize}</th>` +
      `</tr></thead><tbody>${p.items
        .map(
          (i) =>
            `<tr><td style="${cell}">${esc(i.name)}</td><td style="${cell}text-align:right">${money(i.single)}</td><td style="${cell}text-align:right">${money(i.box)}</td></tr>`,
        )
        .join("")}</tbody></table>`,
    `<p style="margin:18px 0 6px"><strong>Retailer Benefits</strong></p>`,
    `<ul style="margin:0 0 14px;padding-left:20px">${benefits.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`,
    ...outro.map(para),
    para("God bless,"),
    `<p style="margin:0 0 14px"><strong>${esc(signature[0])}</strong><br>${signature.slice(1).map(esc).join("<br>")}</p>`,
    `<p style="margin:0 0 18px"><strong>${esc(BRAND.tagline)}</strong></p>`,
    `<p style="margin:0;font-size:12px;opacity:0.75">${esc(PRICE_LIST_OPT_OUT)}<br><br>${BRAND.postalAddress.map(esc).join("<br>")}</p>`,
    `</div>`,
  ].join("");

  return { subject: PRICE_LIST_SUBJECT, text, html };
}

/** First name of the person to greet, or "<short business name> team" when no one is on file. */
export function greetingFor(contact: string | null | undefined, businessName: string): string {
  const first = (contact ?? "").replace(/\s+/g, " ").trim().split(" ")[0];
  if (first) return first;
  const short = businessName.replace(/\s+/g, " ").trim();
  return short ? `${short} team` : "there";
}
