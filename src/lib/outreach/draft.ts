import { BRAND, lineFacts } from "./brand";
import { DEFAULT_PRICE_LIST, priceListFacts, type PriceList } from "./price-list";

/**
 * Pure helpers for outreach drafts: what the AI is told about a prospect,
 * the parts of a message the AI never writes (sign-off, postal address,
 * opt-out), and the links that hand a finished draft to the rep's own
 * email or Instagram. Nothing here sends anything.
 */

export const OUTREACH_CHANNELS = ["email", "instagram"] as const;
export type OutreachChannel = (typeof OUTREACH_CHANNELS)[number];

export const OUTREACH_LANGUAGES = ["en", "es"] as const;
export type OutreachLanguage = (typeof OUTREACH_LANGUAGES)[number];

/** Tag that blocks every outreach draft for a prospect, on every channel. */
export const DO_NOT_CONTACT_TAG = "do-not-contact";

export const isDoNotContact = (tags: readonly string[] | null | undefined) =>
  Boolean(tags?.some((t) => t.trim().toLowerCase() === DO_NOT_CONTACT_TAG));

export type OutreachProspect = {
  businessName: string;
  businessType?: string | null;
  city?: string | null;
  state?: string | null;
  description?: string | null;
  website?: string | null;
  instagram?: string | null;
  email?: string | null;
  contactEmail?: string | null;
  ownerName?: string | null;
  buyerName?: string | null;
  managerName?: string | null;
  decisionMakerName?: string | null;
  decisionMakerRole?: string | null;
  currentBrands?: string | null;
  loungeSeats?: number | null;
  humidorSize?: string | null;
  aiDna?: string[];
  igFollowers?: number | null;
};

const clean = (s: string | null | undefined, max = 400) =>
  (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** The person to greet, when the record names one. Never guessed. */
export function contactName(p: OutreachProspect): { name: string; role: string } | null {
  const picks: [string | null | undefined, string][] = [
    [p.decisionMakerName, clean(p.decisionMakerRole, 60) || "decision maker"],
    [p.buyerName, "buyer"],
    [p.ownerName, "owner"],
    [p.managerName, "manager"],
  ];
  for (const [name, role] of picks) {
    const n = clean(name, 80);
    if (n) return { name: n, role };
  }
  return null;
}

/**
 * Everything the AI may say about the prospect, one fact per line. A blank
 * field produces no line, so the model has nothing to embroider.
 */
export function prospectFacts(p: OutreachProspect): string[] {
  const lines: string[] = [`Business name: ${clean(p.businessName, 120)}`];
  const type = clean(p.businessType, 80);
  if (type) lines.push(`Type of business: ${type}`);
  const where = [clean(p.city, 80), clean(p.state, 40)].filter(Boolean).join(", ");
  if (where) lines.push(`Location: ${where}`);
  const contact = contactName(p);
  if (contact) lines.push(`Contact: ${contact.name} (${contact.role})`);
  const about = clean(p.description, 500);
  if (about) lines.push(`About them (from our records): ${about}`);
  if (p.aiDna?.length) lines.push(`What they're known for: ${p.aiDna.map((t) => clean(t, 40)).filter(Boolean).slice(0, 8).join(", ")}`);
  const brands = clean(p.currentBrands, 300);
  if (brands) lines.push(`Brands they carry: ${brands}`);
  if (p.loungeSeats) lines.push(`Lounge seats: ${p.loungeSeats}`);
  const humidor = clean(p.humidorSize, 40);
  if (humidor) lines.push(`Humidor: ${humidor}`);
  const seen = [p.website ? "their website" : null, p.instagram ? "their Instagram" : null].filter(Boolean);
  lines.push(
    seen.length
      ? `We have looked at: ${seen.join(" and ")}`
      : "We have NOT seen their website or Instagram — do not say or imply that we have.",
  );
  return lines;
}

/** Brand facts for the prompt. Pricing only when the rep asked for it. */
export function brandFacts(opts: { pricing: boolean; priceList?: PriceList }): string[] {
  return [
    `Company: ${BRAND.shortName} (${BRAND.company})`,
    `Website: ${BRAND.website}`,
    `Sender: ${BRAND.sender.name}, ${BRAND.sender.title}`,
    `Purpose of this message: ${BRAND.ask}`,
    `Samples: ${BRAND.samples}`,
    `Shipping: ${BRAND.shipping}`,
    ...lineFacts().map((l) => `The cigars: ${l}`),
    ...BRAND.reasons.map((r) => `Why carry us: ${r}`),
    ...(opts.pricing
      ? priceListFacts(opts.priceList ?? DEFAULT_PRICE_LIST)
      : ["Pricing: do not state any price, margin or minimum order in this message."]),
  ];
}

/** Instagram handle from "@name", "name" or a profile URL; null if it isn't one. */
export function instagramHandle(input: string | null | undefined): string | null {
  if (!input) return null;
  const h = input
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .replace(/[/?#].*$/, "")
    .trim();
  return /^[A-Za-z0-9._]{1,30}$/.test(h) ? h : null;
}

export function instagramProfileUrl(input: string | null | undefined): string | null {
  const h = instagramHandle(input);
  return h ? `https://www.instagram.com/${h}/` : null;
}

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

/** The address on file to write to: the named contact's first, then the business one. */
export function recipientEmail(p: Pick<OutreachProspect, "email" | "contactEmail">): string | null {
  for (const e of [p.contactEmail, p.email]) {
    const v = (e ?? "").trim();
    if (EMAIL_RE.test(v)) return v;
  }
  return null;
}

export const OPT_OUT_LINE: Record<OutreachLanguage, string> = {
  en: "Not interested? Just reply and tell me, and I won't write again.",
  es: "¿No le interesa? Respóndame y no le vuelvo a escribir.",
};

/** Sign-off, written by us rather than the AI so the name and number are always right. */
export function signature(channel: OutreachChannel): string {
  const s = BRAND.sender;
  if (channel === "instagram") return `${s.firstName}\n${BRAND.shortName}`;
  return [s.name, `${s.title} | Heaven's Leaf Cigars Co.`, s.phone].join("\n");
}

/** Postal address and opt-out line that close every email. */
export function emailFooter(language: OutreachLanguage): string {
  return [OPT_OUT_LINE[language], "", ...BRAND.postalAddress].join("\n");
}

/** Drop a sign-off the model added anyway, so ours doesn't appear twice. */
function stripTrailingSignoff(body: string): string {
  const s = BRAND.sender;
  const signoff = new RegExp(
    `^\\s*(?:[-—–]+\\s*)?(?:${s.name}|${s.firstName}|${BRAND.shortName}|Heaven's Leaf Cigars Co\\.?|${s.title}.*|${s.phone.replace(/-/g, "[-. ]?")})\\s*[,.]?\\s*$`,
    "i",
  );
  const lines = body.replace(/\r\n/g, "\n").trimEnd().split("\n");
  while (lines.length > 1 && (lines[lines.length - 1].trim() === "" || signoff.test(lines[lines.length - 1]))) {
    lines.pop();
  }
  return lines.join("\n").trimEnd();
}

/** The full message as it should be sent: AI body + our sign-off (+ footer for email). */
export function assembleMessage(body: string, channel: OutreachChannel, language: OutreachLanguage): string {
  const parts = [stripTrailingSignoff(body), signature(channel)];
  if (channel === "email") parts.push(emailFooter(language));
  return parts.join("\n\n");
}

/** True when an email still carries the postal address and the opt-out line. */
export function emailIsCompliant(text: string, language: OutreachLanguage): boolean {
  const flat = text.replace(/\s+/g, " ");
  return (
    BRAND.postalAddress.every((line) => flat.includes(line)) && flat.includes(OPT_OUT_LINE[language])
  );
}

/** Opens the rep's own mail app with the draft filled in. They press send. */
export function mailtoUrl(to: string, subject: string, body: string): string {
  const enc = (s: string) => encodeURIComponent(s.replace(/\r?\n/g, "\r\n"));
  return `mailto:${encodeURIComponent(to).replace(/%40/g, "@")}?subject=${enc(subject)}&body=${enc(body)}`;
}

/** Claims a tobacco brand must not make. A draft that trips this is rejected, not sent to the rep. */
const HEALTH_CLAIM =
  /\b(health(?:y|ier|iest)?|healthful|safer?|harmless|less harmful|reduced[- ]risk|risk[- ]free|good for you|stress relief|relieves? stress|therapeutic|medicinal|non[- ]addictive|natural(?:ly)? safe|organic|additive[- ]free|clean smoke)\b/i;

export const hasHealthClaim = (text: string) => HEALTH_CLAIM.test(text);

/** Instagram DMs are capped at 1,000 characters. */
export const INSTAGRAM_DM_LIMIT = 1000;

export type OutreachInfluencer = {
  name: string;
  handle?: string | null;
  platform?: string | null;
  niche?: string | null;
  bio?: string | null;
  location?: string | null;
};

/** What the AI may say about a creator. Follower counts are left out on purpose: no flattery by numbers. */
export function influencerFacts(i: OutreachInfluencer): string[] {
  const lines: string[] = [`Name on their profile: ${clean(i.name, 120)}`];
  const handle = clean(i.handle, 40).replace(/^@/, "");
  if (handle) lines.push(`Handle: @${handle}`);
  const platform = clean(i.platform, 40);
  if (platform) lines.push(`Platform: ${platform}`);
  const niche = clean(i.niche, 120);
  if (niche) lines.push(`What they post about: ${niche}`);
  const bio = clean(i.bio, 400);
  if (bio) lines.push(`Their bio, in their words: ${bio}`);
  const where = clean(i.location, 80);
  if (where) lines.push(`Location: ${where}`);
  return lines;
}

/** Brand facts for a message to a creator: the cigars and the no-strings offer. Never prices. */
export function creatorBrandFacts(): string[] {
  return [
    `Company: ${BRAND.shortName} (${BRAND.company})`,
    `Sender: ${BRAND.sender.name}, ${BRAND.sender.title}`,
    ...BRAND.creatorOffer.map((l) => `The offer: ${l}`),
    ...lineFacts()
      .filter((l) => !l.startsWith("Why it works in a lounge"))
      .map((l) => `The cigars: ${l}`),
  ];
}

/** Asking for a post in exchange for product. We don't, and a draft that does is thrown away. */
const POST_ASK =
  /\b(in exchange for|in return for|if you (?:could |can |would )?(?:post|share|tag|review)|would love (?:for you )?(?:to|a) (?:post|share|tag|shout|feature|review)|(?:post|share|tag us|shout ?out|feature us|review it) (?:on|in|to) your|collab(?:oration)? post|promo code|affiliate|ambassador|sponsor)/i;

export const asksForPost = (text: string) => POST_ASK.test(text);
