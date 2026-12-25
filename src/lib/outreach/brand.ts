/**
 * The brand facts outreach drafts are allowed to use.
 *
 * This is the only place a draft gets facts about Heaven's Leaf from. The AI is
 * told to use nothing else, so a wrong number here ends up in a message to a
 * retailer — change it here, not in a prompt.
 */

export const BRAND = {
  company: "Heaven's Leaf Cigars Co., LLC",
  shortName: "Heaven's Leaf",
  website: "https://www.heavensleaf.com",

  sender: {
    name: "Ozzy Otero",
    firstName: "Ozzy",
    title: "Co-Founder",
    phone: "305-562-8628",
    email: "osi@heavensleaf.com",
  },

  /** Required in every commercial email (CAN-SPAM). */
  postalAddress: ["Heaven's Leaf Cigars Co., LLC", "15611 SW 54th Terrace", "Miami, FL 33185"],

  /** What a first message is for. */
  ask:
    "Introduce Heaven's Leaf, say we'd like to work with them, and offer to send samples. " +
    "The goal is a relationship with the retailer, not an order in the first message.",

  samples:
    "A complimentary Duo Pack (two cigars). Heaven's Leaf pays the shipping. No purchase commitment.",

  wholesale: {
    perCigar: 6.8,
    boxOf10: 68,
    suggestedRetailPerCigar: 12,
    minimumOpeningOrder: 300,
  },

  shipping: "Anywhere in the United States.",

  reasons: [
    "Handmade in Nicaragua by master blender Gabriel Castillo, who has 28 years of experience.",
    "The cigars have been selling well at the shops that carry them, with a good margin for the retailer.",
    "Carried by South Florida retailers including Sabor Havana Cigar Lounge and The Burnt Leaf.",
    "We back our retailers and build long-term relationships through community and our Don't Smoke Alone initiative.",
  ],

  voice:
    "Blue-collar, chill, approachable, authentic, confident and conversational. " +
    "Sound like a fellow cigar guy, not a corporate salesperson.",

  never: [
    "aggressive or pushy sales tactics",
    "corporate jargon",
    "exaggerated claims",
    "compliments that aren't backed by a fact about the prospect",
    "health claims of any kind about cigars",
    "criticism of other brands",
    "anything about the prospect or about Heaven's Leaf that isn't in the facts provided",
  ],
} as const;

/** Retailer gross margin at the suggested retail price, as a whole-number-ish percent (43.3). */
export function retailMarginPct(): number {
  const { perCigar, suggestedRetailPerCigar } = BRAND.wholesale;
  return Math.round(((suggestedRetailPerCigar - perCigar) / suggestedRetailPerCigar) * 1000) / 10;
}

const usd = (v: number) => (Number.isInteger(v) ? `$${v}` : `$${v.toFixed(2)}`);

/** Pricing lines, only handed to the AI when the rep asks for pricing in the message. */
export function pricingFacts(): string[] {
  const w = BRAND.wholesale;
  return [
    `Wholesale: ${usd(w.perCigar)} per cigar, ${usd(w.boxOf10)} per box of 10.`,
    `Suggested retail: ${usd(w.suggestedRetailPerCigar)} per cigar, which is a ${retailMarginPct()}% gross margin for the retailer.`,
    `Minimum opening order: ${usd(w.minimumOpeningOrder)}.`,
  ];
}
