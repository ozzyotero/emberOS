import "server-only";
import { z } from "zod";
import { openai, MODELS } from "@/lib/openai";
import { prisma } from "@/lib/prisma";
import {
  US_STATES,
  bboxOf,
  padBbox,
  parseSimpleRegion,
  validateBbox,
  type RegionCity,
  type ResolvedRegion,
} from "@/lib/lounge-finder/region";
import { classifyPlace } from "@/lib/lounge-finder/relevance";
import { openAiProblem } from "@/server/ai/web-research";

/**
 * Turn what a person typed — "South Florida", "Georgia", "33139",
 * "20 miles around Savannah" — into an area we can search: a bounding box,
 * the states it touches and its main cities. The result is shown back for
 * confirmation before anything is searched.
 */

const Schema = z.object({
  understood: z.boolean(),
  label: z.string(),
  covers: z.string(),
  states: z.array(z.string()),
  bbox: z.object({ minLat: z.number(), maxLat: z.number(), minLng: z.number(), maxLng: z.number() }),
  cities: z.array(z.object({ name: z.string(), state: z.string() })),
});

/** Cities with the most cigar businesses on the base list, biggest first. */
function topCities(rows: { name: string; category: string | null; city: string | null; state: string | null }[], limit = 25): RegionCity[] {
  const counts = new Map<string, { city: RegionCity; n: number }>();
  for (const r of rows) {
    if (!r.city || !r.state || classifyPlace(r.name, r.category) === null) continue;
    const key = `${r.city.trim().toLowerCase()}|${r.state}`;
    const cur = counts.get(key);
    if (cur) cur.n++;
    else counts.set(key, { city: { name: r.city.trim(), state: r.state }, n: 1 });
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).slice(0, limit).map((c) => c.city);
}

/**
 * States, "City, ST" and ZIP codes are read straight from the base list —
 * no AI call, so they keep working when the AI is unavailable. Returns null
 * for anything fuzzier, or when the base list has nothing there.
 */
async function resolveFromBaseList(query: string): Promise<ResolvedRegion | null> {
  const simple = parseSimpleRegion(query);
  if (!simple) return null;
  const select = { name: true, category: true, city: true, state: true, lat: true, lng: true } as const;

  if (simple.kind === "state") {
    const rows = await prisma.placeListing.findMany({ where: { state: simple.state }, select });
    const bbox = bboxOf(rows);
    if (!bbox) return null;
    const name = US_STATES[simple.state]!;
    return { label: name, covers: `The whole state of ${name}.`, states: [simple.state], bbox: padBbox(bbox), cities: topCities(rows) };
  }
  if (simple.kind === "city") {
    const rows = await prisma.placeListing.findMany({
      where: { state: simple.state, city: { equals: simple.city, mode: "insensitive" } },
      select,
    });
    const bbox = bboxOf(rows);
    if (!bbox) return null;
    const city = rows[0]!.city ?? simple.city;
    // Pad to roughly 15 miles across so the suburbs are included.
    return {
      label: `${city}, ${simple.state}`,
      covers: `${city}, ${US_STATES[simple.state]} and its immediate surroundings.`,
      states: [simple.state],
      bbox: padBbox(bbox, 0.25),
      cities: [{ name: city, state: simple.state }],
    };
  }
  const rows = await prisma.placeListing.findMany({ where: { postcode: { startsWith: simple.zip } }, select });
  const bbox = bboxOf(rows);
  const state = rows[0]?.state;
  if (!bbox || !state) return null;
  return {
    label: `ZIP ${simple.zip}`,
    covers: `ZIP code ${simple.zip}${rows[0]?.city ? ` (${rows[0].city}, ${state})` : ""} and the area around it.`,
    states: [state],
    // About 7 miles across — a ZIP search should stay local.
    bbox: padBbox(bbox, 0.1),
    cities: topCities(rows, 1),
  };
}

export async function resolveRegion(
  query: string,
): Promise<{ ok: true; region: ResolvedRegion } | { ok: false; error: string }> {
  const q = query.trim().slice(0, 200);
  if (q.length < 2) return { ok: false, error: "Type a region — a state, a metro area, a city or a ZIP code." };
  const direct = await resolveFromBaseList(q);
  if (direct) {
    const problem = validateBbox(direct.bbox);
    return problem ? { ok: false, error: problem } : { ok: true, region: direct };
  }
  try {
    const r = await openai().chat.completions.create(
      {
        model: MODELS.primary(),
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `You turn a sales territory described in plain words into a search area inside the United States.

Return STRICT JSON:
{"understood": true, "label": "", "covers": "", "states": [""], "bbox": {"minLat": 0, "maxLat": 0, "minLng": 0, "maxLng": 0}, "cities": [{"name": "", "state": ""}]}

- label: a short clean name ("South Florida", "Georgia", "Savannah area").
- covers: one sentence a salesperson can check, naming the counties or metro areas included.
- states: 2-letter codes of every state the area touches.
- bbox: the smallest latitude/longitude box that contains the whole area, in decimal degrees (west longitudes negative). For a ZIP code or a "within N miles of X" request, the box around that point or radius.
- cities: the main cities inside the area where cigar lounges are most likely, largest markets first — up to 25 for a state, fewer for a small area. Every city must be inside the bbox and in one of the states.
- If the text is not a place in the United States, or is too vague to draw a box around, return "understood": false and put what's missing in "covers".`,
          },
          { role: "user", content: q },
        ],
      },
      { timeout: 40_000, maxRetries: 0 },
    );
    const parsed = Schema.safeParse(JSON.parse(r.choices[0]?.message?.content ?? ""));
    if (!parsed.success) return { ok: false, error: "Couldn't work out that area — try naming a state, metro area or city." };
    const d = parsed.data;
    if (!d.understood) {
      return { ok: false, error: d.covers?.trim() || "That doesn't look like a place in the United States." };
    }
    const bbox = padBbox(d.bbox);
    const problem = validateBbox(bbox);
    if (problem) return { ok: false, error: problem };
    const states = [...new Set(d.states.map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]{2}$/.test(s)))];
    if (states.length === 0) return { ok: false, error: "Couldn't tell which state that is in." };
    const seen = new Set<string>();
    const cities = d.cities
      .map((c) => ({ name: c.name.trim(), state: c.state.trim().toUpperCase() }))
      .filter((c) => c.name && states.includes(c.state) && !seen.has(`${c.name}|${c.state}`) && seen.add(`${c.name}|${c.state}`))
      .slice(0, 40);
    return { ok: true, region: { label: d.label.trim() || q, covers: d.covers.trim(), states, bbox, cities } };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const known = openAiProblem(msg);
    if (known) {
      return { ok: false, error: `${known} A state, "City, ST" or a ZIP code still works without the AI.` };
    }
    if (/timed? ?out/i.test(msg)) return { ok: false, error: "Working out the area took too long — try again." };
    return { ok: false, error: `Couldn't work out that area: ${msg.slice(0, 140)}` };
  }
}
