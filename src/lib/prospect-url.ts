/**
 * Reading a pasted link: what kind of page it is and what the address
 * itself already tells us (an Instagram handle, a Google Maps place name
 * and pin). Pure: nothing here touches the network.
 */

export type LinkKind = "instagram" | "google_maps" | "facebook" | "yelp" | "website";

export type ParsedLink = {
  kind: LinkKind;
  /** Normalized https URL. */
  url: string;
  host: string;
  instagramHandle?: string;
  /** Business name as written in a Google Maps address. */
  placeName?: string;
  lat?: number;
  lng?: number;
  /** A short Google link that only reveals the place after following its redirect. */
  short?: boolean;
};

export const LINK_KIND_LABEL: Record<LinkKind, string> = {
  instagram: "Instagram profile",
  google_maps: "Google Maps place",
  facebook: "Facebook page",
  yelp: "Yelp listing",
  website: "Website",
};

/** Google hosts that only redirect to the real Maps address. */
export const GOOGLE_SHORT_HOSTS = ["maps.app.goo.gl", "goo.gl", "g.co", "share.google", "g.page"];

const IG_RESERVED = new Set([
  "p", "reel", "reels", "explore", "stories", "accounts", "tv", "direct", "about", "developer", "legal", "web",
]);

const hostIs = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);
const isGoogleHost = (host: string) => /(^|\.)google\.[a-z.]{2,6}$/.test(host);

/** Hosts we never read: this machine, private networks, bare IPs. */
function isPrivateHost(host: string): boolean {
  if (!host.includes(".")) return true;
  if (/^[\d.]+$/.test(host) || host.includes(":")) return true;
  return /(^|\.)(localhost|local|internal|lan|home|corp|test|invalid|example)$/.test(host);
}

/** Name and pin from a Google Maps address, when it carries them. */
export function parseGoogleMapsUrl(u: URL): { placeName?: string; lat?: number; lng?: number } {
  const out: { placeName?: string; lat?: number; lng?: number } = {};
  const place = u.pathname.match(/\/maps\/place\/([^/@]+)/);
  const raw = place?.[1] ?? u.searchParams.get("q") ?? u.searchParams.get("query") ?? undefined;
  if (raw) {
    let name = raw.replace(/\+/g, " ");
    try {
      name = decodeURIComponent(name);
    } catch {
      /* keep as written */
    }
    name = name.replace(/\s+/g, " ").trim();
    // A bare pin ("25.77,-80.19") is not a name.
    if (name && !/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(name)) out.placeName = name.slice(0, 200);
  }
  // !3d…!4d… is the place's own pin; @… is only where the map was centered.
  const pin = u.pathname.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) ?? u.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (pin) {
    const lat = Number(pin[1]);
    const lng = Number(pin[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      out.lat = lat;
      out.lng = lng;
    }
  }
  return out;
}

export function parseProspectUrl(input: string): { ok: true; link: ParsedLink } | { ok: false; error: string } {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Paste a link first." };
  if (raw.length > 2000) return { ok: false, error: "That link is too long." };
  if (/\s/.test(raw)) return { ok: false, error: "That doesn't look like a link. Paste just the web address." };
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { ok: false, error: "That doesn't look like a link. Paste the full web address." };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    return { ok: false, error: "Only web links (http or https) can be read." };
  }
  if (u.username || u.password) return { ok: false, error: "Links with a username or password in them can't be read." };
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (isPrivateHost(host)) return { ok: false, error: "That address isn't a public website." };
  u.protocol = "https:";
  u.hash = "";
  const base = { url: u.toString(), host };

  if (hostIs(host, "instagram.com")) {
    const parts = u.pathname.split("/").filter(Boolean);
    const handle = parts[0] === "stories" ? parts[1] : parts[0];
    if (!handle || IG_RESERVED.has(handle.toLowerCase()) || !/^[A-Za-z0-9._]{1,30}$/.test(handle)) {
      return { ok: false, error: "That's an Instagram post or page, not a profile. Paste the link to their profile." };
    }
    return {
      ok: true,
      link: { kind: "instagram", url: `https://www.instagram.com/${handle}/`, host, instagramHandle: handle },
    };
  }

  if (GOOGLE_SHORT_HOSTS.some((h) => hostIs(host, h))) {
    return { ok: true, link: { kind: "google_maps", ...base, short: true } };
  }
  if (isGoogleHost(host)) {
    if (host.startsWith("maps.") || u.pathname.startsWith("/maps") || host.startsWith("business.")) {
      return { ok: true, link: { kind: "google_maps", ...base, ...parseGoogleMapsUrl(u) } };
    }
    return { ok: false, error: "That's a Google search link. Open the place in Google Maps and paste that link." };
  }

  if (hostIs(host, "facebook.com") || hostIs(host, "fb.com")) return { ok: true, link: { kind: "facebook", ...base } };
  if (hostIs(host, "yelp.com")) return { ok: true, link: { kind: "yelp", ...base } };
  return { ok: true, link: { kind: "website", ...base } };
}

/** A public http(s) link, or null. Used to clean links the AI returns. */
export function cleanPublicUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const r = parseProspectUrl(value.replace(/[.,;)\]]+$/, ""));
  return r.ok ? r.link.url : null;
}

/** Keep a link only when it is on the site it claims to be ("facebook.com"…). */
export function cleanUrlOn(value: unknown, domain: string): string | null {
  const url = cleanPublicUrl(value);
  if (!url) return null;
  return hostIs(new URL(url).hostname.replace(/^www\./, ""), domain) ? url : null;
}

/** Canonical Instagram profile link, or null if the value isn't a profile. */
export function cleanInstagramUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const v = value.trim();
  const r = parseProspectUrl(/instagram\.com/i.test(v) ? v : `https://www.instagram.com/${v.replace(/^@/, "")}`);
  return r.ok && r.link.kind === "instagram" ? r.link.url : null;
}

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i;
export const cleanEmail = (value: unknown): string | null =>
  typeof value === "string" && EMAIL_RE.test(value.trim()) ? value.trim().toLowerCase() : null;
