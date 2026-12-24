/** Region shapes and sanity checks for Lounge Finder — pure. */

export type Bbox = { minLat: number; maxLat: number; minLng: number; maxLng: number };

export type RegionCity = { name: string; state: string };

export type ResolvedRegion = {
  /** Clean display name, e.g. "South Florida" */
  label: string;
  /** What the area covers, in one sentence, so a person can confirm it */
  covers: string;
  /** 2-letter state codes the area touches */
  states: string[];
  bbox: Bbox;
  /** Main cities, biggest cigar markets first */
  cities: RegionCity[];
};

// Lower 48 + Alaska + Hawaii + Puerto Rico, generously.
const US: Bbox = { minLat: 17.5, maxLat: 71.6, minLng: -179.2, maxLng: -64.5 };

/** Largest box we'll search in one go — a bit more than Texas. */
export const MAX_SPAN_DEG = { lat: 12, lng: 15 };

export function validateBbox(b: Bbox): string | null {
  const nums = [b.minLat, b.maxLat, b.minLng, b.maxLng];
  if (nums.some((n) => typeof n !== "number" || !Number.isFinite(n))) return "The area has no usable coordinates.";
  if (b.minLat >= b.maxLat || b.minLng >= b.maxLng) return "The area's corners are the wrong way round.";
  if (b.minLat < US.minLat || b.maxLat > US.maxLat || b.minLng < US.minLng || b.maxLng > US.maxLng) {
    return "That area is outside the United States.";
  }
  if (b.maxLat - b.minLat > MAX_SPAN_DEG.lat || b.maxLng - b.minLng > MAX_SPAN_DEG.lng) {
    return "That area is too large to search at once — try one state or a region of a state.";
  }
  return null;
}

export function inBbox(lat: number, lng: number, b: Bbox): boolean {
  return lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng;
}

/** Grow tiny boxes (a ZIP code, a small town) so nearby lounges aren't cut off. */
export function padBbox(b: Bbox, minSpanDeg = 0.15): Bbox {
  const padLat = Math.max(0, (minSpanDeg - (b.maxLat - b.minLat)) / 2);
  const padLng = Math.max(0, (minSpanDeg - (b.maxLng - b.minLng)) / 2);
  return { minLat: b.minLat - padLat, maxLat: b.maxLat + padLat, minLng: b.minLng - padLng, maxLng: b.maxLng + padLng };
}

/** How many AI city searches a territory may queue, given what's been used this month. */
export function agentBudget(opts: { wanted: number; perTerritory: number; monthlyCap: number; usedThisMonth: number }): number {
  const left = Math.max(0, opts.monthlyCap - opts.usedThisMonth);
  return Math.max(0, Math.min(opts.wanted, opts.perTerritory, left));
}

// ─────────────────────────────────────────────────────────────────
// Reading a typed region without AI: states, "City, ST" and ZIP codes
// ─────────────────────────────────────────────────────────────────

export const US_STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  PR: "Puerto Rico", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas",
  UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

const STATE_BY_NAME = new Map(Object.entries(US_STATES).map(([code, name]) => [name.toLowerCase(), code]));

function stateCode(text: string): string | null {
  const t = text.trim().replace(/\.$/, "");
  if (/^[A-Za-z]{2}$/.test(t) && US_STATES[t.toUpperCase()]) return t.toUpperCase();
  return STATE_BY_NAME.get(t.toLowerCase().replace(/^(the\s+)?state\s+of\s+/, "")) ?? null;
}

const PART_OF_STATE =
  /^(north|south|east|west|central|middle|upper|lower|northern|southern|eastern|western|north\s?east(ern)?|north\s?west(ern)?|south\s?east(ern)?|south\s?west(ern)?|upstate|downstate|coastal|greater|metro|rural|inland|all of|the)\b/i;

export type SimpleRegion =
  | { kind: "state"; state: string }
  | { kind: "city"; city: string; state: string }
  | { kind: "zip"; zip: string };

/**
 * Recognize the unambiguous forms: "Georgia", "GA", "Savannah, GA",
 * "Savannah Georgia", "33139". Anything else ("South Florida", "20 miles
 * around Tampa") returns null and goes to the AI.
 *
 * A bare two-letter word is only read as a state when it is upper-case, so
 * "in", "or", "me" and "hi" aren't mistaken for Indiana, Oregon, Maine, Hawaii.
 */
export function parseSimpleRegion(query: string): SimpleRegion | null {
  const q = query.trim().replace(/\s+/g, " ");
  if (!q) return null;
  const zip = q.match(/^(\d{5})(-\d{4})?$/);
  if (zip) return { kind: "zip", zip: zip[1]! };

  if (q.length === 2) return q === q.toUpperCase() && US_STATES[q] ? { kind: "state", state: q } : null;
  const whole = stateCode(q);
  if (whole) return { kind: "state", state: whole };

  const comma = q.match(/^(.+?),\s*(.+)$/);
  if (comma) {
    const st = stateCode(comma[2]!);
    return st && /^[\p{L} .'-]+$/u.test(comma[1]!) ? { kind: "city", city: comma[1]!.trim(), state: st } : null;
  }
  // "Savannah Georgia" / "Savannah GA" — the state is the last one or two words.
  // "South Florida" or "Coastal Georgia" is part of a state, not a city in it.
  if (PART_OF_STATE.test(q)) return null;
  const words = q.split(" ");
  for (const take of [2, 1]) {
    if (words.length <= take) continue;
    const tail = words.slice(-take).join(" ");
    const st = take === 1 && tail.length === 2 && tail !== tail.toUpperCase() ? null : stateCode(tail);
    const city = words.slice(0, -take).join(" ");
    if (st && /^[\p{L} .'-]+$/u.test(city)) return { kind: "city", city, state: st };
  }
  return null;
}

/** Smallest box around a set of points, or null when there are none. */
export function bboxOf(points: { lat: number; lng: number }[]): Bbox | null {
  if (points.length === 0) return null;
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const p of points) {
    minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat);
    minLng = Math.min(minLng, p.lng); maxLng = Math.max(maxLng, p.lng);
  }
  return { minLat, maxLat, minLng, maxLng };
}
