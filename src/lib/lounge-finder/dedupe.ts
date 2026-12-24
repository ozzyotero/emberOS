/**
 * Duplicate matching for found places — pure, no database.
 *
 * Order: phone, then website domain, then similar name close by. Anything
 * short of certain goes to a person ("review"); nothing is merged silently.
 */

export type Matchable = {
  id: string;
  name: string;
  phone?: string | null;
  website?: string | null;
  city?: string | null;
  state?: string | null;
  lat?: number | null;
  lng?: number | null;
};

export type MatchResult =
  | { kind: "none" }
  | { kind: "duplicate" | "review"; id: string; reason: string };

/** Last 10 digits of a US number, or null when there aren't 10. */
export function normalizePhone(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.length < 10) return null;
  return d.slice(-10);
}

// Link-in-bio hosts and social sites are shared by thousands of businesses.
const SHARED_HOSTS = new Set([
  "facebook.com", "instagram.com", "linktr.ee", "yelp.com", "google.com", "business.site", "wixsite.com",
  "square.site", "godaddysites.com", "weebly.com", "wordpress.com", "blogspot.com", "tiktok.com", "x.com",
  "twitter.com", "linkedin.com", "youtube.com", "bit.ly", "simpletix.com", "eventbrite.com", "toasttab.com",
]);

/** Registrable-ish domain of a URL ("https://www.Foo.com/x" → "foo.com"); null for shared hosts. */
export function domainOf(url: string | null | undefined): string | null {
  const raw = (url ?? "").trim();
  if (!raw) return null;
  let host: string;
  try {
    host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase();
  } catch {
    return null;
  }
  host = host.replace(/^www\./, "");
  if (!host.includes(".")) return null;
  for (const s of SHARED_HOSTS) if (host === s || host.endsWith(`.${s}`)) return null;
  return host;
}

const STOP = new Set(["the", "and", "of", "co", "company", "inc", "llc", "ltd", "corp", "shop", "store", "a", "at", "by"]);

/** Lowercased significant words of a business name. */
export function nameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t && !STOP.has(t));
}

/** 0–1: shared words ÷ all words (Jaccard), so word order and "LLC" don't matter. */
export function nameSimilarity(a: string, b: string): number {
  const ta = new Set(nameTokens(a));
  const tb = new Set(nameTokens(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / (ta.size + tb.size - shared);
}

export function haversineMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const sameText = (a?: string | null, b?: string | null) =>
  Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

function distance(a: Matchable, b: Matchable): number | null {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
  return haversineMeters(a.lat, a.lng, b.lat, b.lng);
}

/** Name similarity at or above this, in the same spot, is the same business. */
export const NAME_MATCH = 0.75;
/** Below a match but worth a person's eyes. */
export const NAME_REVIEW = 0.5;
export const SAME_SPOT_METERS = 100;

/** Compare one found place against one known record. */
export function compare(found: Matchable, known: Matchable): MatchResult {
  const phoneA = normalizePhone(found.phone);
  if (phoneA && phoneA === normalizePhone(known.phone)) {
    return { kind: "duplicate", id: known.id, reason: "Same phone number" };
  }

  const dist = distance(found, known);
  const sameCity = sameText(found.city, known.city) && (!found.state || !known.state || sameText(found.state, known.state));
  const near = dist != null ? dist <= SAME_SPOT_METERS : null;

  const domA = domainOf(found.website);
  if (domA && domA === domainOf(known.website)) {
    // A chain shares one website across locations — only the same place is a duplicate.
    if (near === true || (near === null && sameCity)) {
      return { kind: "duplicate", id: known.id, reason: "Same website, same location" };
    }
    if (near === null && !found.city && !known.city) {
      return { kind: "review", id: known.id, reason: "Same website, location unknown" };
    }
    return { kind: "none" };
  }

  const sim = nameSimilarity(found.name, known.name);
  if (sim >= NAME_MATCH && near === true) {
    return { kind: "duplicate", id: known.id, reason: "Same name within 100 m" };
  }
  if (sim >= NAME_MATCH && (sameCity || near === null) && near !== false) {
    return {
      kind: "review",
      id: known.id,
      reason: sameCity ? "Same name in the same city" : "Same name, location unknown",
    };
  }
  if (sim >= NAME_REVIEW && near === true) {
    return { kind: "review", id: known.id, reason: "Similar name within 100 m" };
  }
  return { kind: "none" };
}

/** Best match across everything known: a certain duplicate beats a review. */
export function findMatch(found: Matchable, known: Matchable[]): MatchResult {
  let review: MatchResult = { kind: "none" };
  for (const k of known) {
    const r = compare(found, k);
    if (r.kind === "duplicate") return r;
    if (r.kind === "review" && review.kind === "none") review = r;
  }
  return review;
}

/** Stable key so re-running a search doesn't list the same place twice. */
export function dedupeKey(p: Pick<Matchable, "name" | "phone" | "website" | "city">): string {
  const phone = normalizePhone(p.phone);
  if (phone) return `p:${phone}`;
  const dom = domainOf(p.website);
  const city = (p.city ?? "").trim().toLowerCase();
  if (dom) return `d:${dom}|${city}`;
  return `n:${nameTokens(p.name).sort().join("-")}|${city}`;
}
