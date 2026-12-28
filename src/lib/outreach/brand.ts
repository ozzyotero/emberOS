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

  /** The cigars themselves. Described in the founders' own words. */
  line: {
    name: "El Cuñado",
    madeBy:
      "Handcrafted in Nicaragua by master blender Gabriel Castillo, who brings 28 years of experience.",
    size: "6 × 52 Toro",
    cigars: [
      {
        name: "El Cuñado Maduro",
        character: "A very approachable Maduro, full of flavor without being harsh.",
        notes: "Espresso, dark chocolate and a subtle citrus sweetness.",
        whoFor:
          "The Maduro for the customer who likes a dark, rich cigar, and the one to hand somebody who thinks Maduros are too much for them.",
      },
      {
        name: "El Cuñado Habano",
        character: "An absolute killer. Flavorful, balanced and full of character.",
        notes: null,
        whoFor:
          "The one the founders reach for first. Balanced enough to be a regular's everyday cigar, with enough character that they remember it.",
      },
      {
        name: "El Cuñado Connecticut",
        character: "Smooth with attitude. A flavorful Connecticut with personality and character.",
        notes: null,
        whoFor:
          "For the customer who wants a smooth cigar but finds most Connecticuts bland.",
      },
    ],
    /** Why the line makes sense on a lounge's shelf. Drawn from the facts above, nothing more. */
    whyItWorks: [
      "Three wrappers, Connecticut, Habano and Maduro, so there is one for whoever walks up to the humidor, whatever they usually smoke.",
      "One size across the line, a 6 × 52 Toro, so it is three facings and easy to stock and reorder.",
      "Each one has flavor and character without being harsh, so it suits a first-timer in the lounge as well as a regular.",
      "It is a small brand, made by a blender with 28 years behind him and sold by the founders themselves, not a rep reading from a catalog.",
    ],
    reception:
      "From our experience, El Cuñado has had a fantastic reception in cigar lounges across South Florida, including Sabor Havana Cigar Lounge and The Burnt Leaf.",
  },

  reasons: [
    "There is a good margin in it for the retailer.",
    "We back our retailers and build long-term relationships through community and our Don't Smoke Alone initiative.",
  ],

  /** How to talk about the cigars, in any channel. */
  cigarTalk: [
    "When talking about the cigars, be anecdotal and conversational.",
    "Speak from the founders' own experience with the cigars and with the lounges that carry them.",
    "Never sound like a product catalog or a spec sheet.",
    "Never invent a testimonial, a customer quote, a rating, an award or a sales figure.",
    "Use only the tasting notes on file. Do not add flavors that aren't listed.",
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

/** The cigar line, one fact per line, for any prompt that needs to know the products. */
export function lineFacts(): string[] {
  const l = BRAND.line;
  return [
    `Our signature line: ${l.name}. ${l.madeBy}`,
    `Three cigars in the line, all in a ${l.size}:`,
    ...l.cigars.map(
      (c) => `${c.name}: ${c.character}${c.notes ? ` Notes: ${c.notes}` : ""} Who it's for: ${c.whoFor}`,
    ),
    ...l.whyItWorks.map((w) => `Why it works in a lounge: ${w}`),
    l.reception,
  ];
}
