/**
 * Is this listing a cigar lounge / premium tobacconist, or noise?
 *
 * Pure rules over the name and the source's category. The public listing
 * data lumps cigar shops in with vape stores, hookah bars and gas stations,
 * so this is the first quality gate before anything reaches a person.
 */

export type Relevance = "lounge" | "cigar_shop" | "tobacco_shop";

export const RELEVANCE_LABEL: Record<Relevance, string> = {
  lounge: "Cigar lounge",
  cigar_shop: "Cigar shop",
  tobacco_shop: "Tobacco shop (unconfirmed)",
};

/** Higher sorts first. */
export const RELEVANCE_RANK: Record<Relevance, number> = { lounge: 3, cigar_shop: 2, tobacco_shop: 1 };

const CIGAR = /\b(cigars?|humidors?|tobacconists?|puros|tabacalera|tabaqueria|tabaquería)\b/i;
const LOUNGE = /\b(lounge|bar|club|social|room|society)\b/i;
// "e-cigarette" contains "cigar" — always check noise first.
const NOISE =
  /\b(vap(e|es|or|ors|ing)\w*|e-?\s?cig\w*|e-?\s?liquid|e-?\s?juice|cigarettes?|hookahs?|shisha|cbd|thc\w*|kratom|delta\s?8|dispensary|cannabis|marijuana|hemp|glass\s?(pipes?|works)|gas|fuel|petrol|convenience|food\s?mart|mini\s?mart|mart|market|outlet|discount|liquors?|beer|wine\s?&?\s?spirits|grocery|supermarket|pharmacy|atm|adult|skate|novelt\w*|gifts?|phone\s?repairs?)\b/i;
// A "smoke shop" that also names cigars may be a real tobacconist — keep it, unconfirmed.
const SOFT_NOISE = /\b(smoke\s?shop|head\s?shop)\b/i;
const NOISE_CATEGORIES = new Set([
  "smoke_and_vape_store",
  "vape_store",
  "hookah_bar",
  "convenience_store",
  "gas_station",
  "atm",
  "liquor_store",
  "cannabis_dispensary",
  "electronics_store",
  "grocery_store",
  "supermarket",
]);

/**
 * Returns null for anything that isn't a cigar business.
 *
 * - A cigar word in the name wins over a noisy category ("Havana Cigar Club"
 *   filed under hookah_bar is still a lounge) unless the name itself is noisy
 *   ("Cigar & Vape Outlet").
 * - "Cigars & Smoke Shop" is kept but unconfirmed: some are real tobacconists.
 * - A plain "tobacco_shop" with no cigar word is kept but marked unconfirmed:
 *   premium tobacconists such as "Smoke Inn" or "Casa de Montecristo" look
 *   exactly like that.
 */
export function classifyPlace(name: string, category?: string | null): Relevance | null {
  const n = name.trim();
  if (!n) return null;
  const cat = (category ?? "").toLowerCase();
  if (NOISE.test(n)) return null;
  const smokeShop = SOFT_NOISE.test(n);
  const cigarName = CIGAR.test(n);

  if (cigarName && smokeShop) return "tobacco_shop";
  if (smokeShop) return null;
  if (cat === "cigar_bar") return "lounge";
  if (cigarName) return LOUNGE.test(n) || cat === "lounge" || cat === "bar" ? "lounge" : "cigar_shop";
  if (NOISE_CATEGORIES.has(cat)) return null;
  if (cat === "tobacco_shop") return "tobacco_shop";
  return null;
}
