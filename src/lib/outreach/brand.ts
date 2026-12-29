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

  /** What we offer a creator. Different from the retailer offer: nothing is asked in return. */
  creatorOffer: [
    "We would like to send them some samples of El Cuñado, on us.",
    "There are no strings attached. We are not asking them to post, review, tag us or mention us.",
    "What we want is their honest opinion of the cigars, good or bad, told to us directly.",
    "We are a small brand and honest feedback from people who smoke a lot of cigars is how we get better.",
  ],

  /** The cigars themselves. Described in the founders' own words. */
  line: {
    name: "El Cuñado",
    madeBy:
      "Handcrafted in Nicaragua by master blender Gabriel Castillo, who brings 28 years of experience.",
    size: "6 × 52 Toro",
    blend: "Nicaraguan binder and Nicaraguan long-filler in all three. Country of origin: Nicaragua.",
    cigars: [
      {
        name: "El Cuñado Connecticut",
        /** How we always refer to it. */
        tagline: "Smooth with attitude",
        character:
          "The morning companion. A golden Connecticut Shade wrapper gives a creamy, mellow draw. A flavorful Connecticut with personality and character.",
        wrapper: "Connecticut Shade",
        strength: "Smooth and mellow (2 of 5)",
        notes: "Cream, light pepper and a clean finish.",
        whoFor:
          "The cigar for coffee and easy starts, and for the customer who wants a smooth cigar but finds most Connecticuts bland.",
      },
      {
        name: "El Cuñado Habano",
        tagline: "An explosion of flavor",
        character:
          "The everyday pleasure. A reddish-brown Habano wrapper delivers balanced spice and cedar with a subtle sweetness. The blend most often passed around the circle.",
        wrapper: "Habano",
        strength: "Medium body (3 of 5)",
        notes: "Spice, cedar and a subtle sweetness.",
        whoFor:
          "Balanced enough to be a regular's everyday cigar, with enough flavor that they remember it. The one that gets shared most.",
      },
      {
        name: "El Cuñado Maduro",
        tagline: "A very approachable Maduro, not harsh at all",
        character:
          "Our boldest expression. A dark, oily Nicaraguan Maduro wrapper over long-fillers from Estelí and Condega. Full of flavor without any harshness.",
        wrapper: "Nicaraguan Maduro",
        strength: "Full body (4 of 5)",
        notes: "Cocoa and dark chocolate, espresso, aged oak and a subtle citrus sweetness.",
        whoFor:
          "For the customer who likes a dark, rich cigar, and the one to hand somebody who thinks Maduros are too much for them.",
      },
    ],
    /** Why the line makes sense on a lounge's shelf. Drawn from the facts above, nothing more. */
    whyItWorks: [
      "Three wrappers and three strengths, a mellow Connecticut, a medium Habano and a full-bodied Maduro, so there is one for whoever walks up to the humidor, whatever they usually smoke.",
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
    'Refer to each cigar the way we do: the Connecticut is "smooth with attitude", the Maduro is "a very approachable Maduro, not harsh at all", the Habano is "an explosion of flavor".',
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
    l.blend,
    ...l.cigars.map(
      (c) =>
        `${c.name}. We call it: "${c.tagline}". ${c.character} Wrapper: ${c.wrapper}. Strength: ${c.strength}. Tasting notes: ${c.notes} Who it's for: ${c.whoFor}`,
    ),
    ...l.whyItWorks.map((w) => `Why it works in a lounge: ${w}`),
    l.reception,
  ];
}
