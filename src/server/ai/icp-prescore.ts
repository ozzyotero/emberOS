import "server-only";
import type { Prospect } from "@prisma/client";
import { ICP_CRITERIA, answersFromEstimate, type IcpAnswers } from "@/lib/icp";
import { stripCitations } from "@/server/social/scout-parse";
import { webResearchError, webResearchJson, type JsonSchema } from "./web-research";

/**
 * AI pre-score: answer the ICP checklist from what's public online
 * (the business's site, Google/Yelp listings and reviews, Instagram), so a
 * new prospect is ranked before anyone has visited. It is an estimate —
 * criteria with no public evidence are left unanswered, and a rep's saved
 * assessment always replaces it.
 */

function criterionSchema(c: (typeof ICP_CRITERIA)[number]): JsonSchema {
  if (c.kind === "boolean") return { type: ["boolean", "null"] };
  if (c.kind === "scale5") return { type: ["integer", "null"], enum: [1, 2, 3, 4, 5, null] };
  return { type: ["string", "null"], enum: [...(c.triLabels ?? []), null] };
}

const KEYS = ICP_CRITERIA.map((c) => c.key);
const nullableString = { type: ["string", "null"] };

const PRESCORE_JSON_SCHEMA: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["recognized", "answers", "evidence", "summary", "city", "state", "instagram"],
  properties: {
    recognized: { type: "boolean" },
    answers: {
      type: "object",
      additionalProperties: false,
      required: KEYS,
      properties: Object.fromEntries(ICP_CRITERIA.map((c) => [c.key, criterionSchema(c)])),
    },
    evidence: {
      type: "object",
      additionalProperties: false,
      required: KEYS,
      properties: Object.fromEntries(KEYS.map((k) => [k, nullableString])),
    },
    summary: nullableString,
    city: nullableString,
    state: nullableString,
    instagram: nullableString,
  },
};

const CRITERIA_GUIDE = ICP_CRITERIA.map((c) => {
  const scale =
    c.kind === "boolean"
      ? "true / false"
      : c.kind === "scale5"
        ? "1 (weak) to 5 (strong)"
        : (c.triLabels ?? []).map((l) => `"${l}"`).join(" / ");
  return `- ${c.key} — ${c.label}: ${scale}`;
}).join("\n");

export type InstagramFacts = {
  handle: string;
  followers: number | null;
  posts: number | null;
  engagementRate: number | null;
  lastPostAt: string | null;
};

function facts(p: Prospect, ig: InstagramFacts | null): string {
  return [
    `Business: ${p.businessName}${p.dba ? ` (DBA ${p.dba})` : ""}`,
    p.businessType && `Type: ${p.businessType}`,
    (p.street || p.city || p.state) && `Location: ${[p.street, p.city, p.state, p.zipCode].filter(Boolean).join(", ")}`,
    p.website && `Website: ${p.website}`,
    p.instagram && `Instagram: ${p.instagram}`,
    ig &&
      `Instagram stats (from Meta, today): @${ig.handle} — ${ig.followers ?? "?"} followers, ${ig.posts ?? "?"} posts` +
        (ig.engagementRate != null ? `, ${ig.engagementRate}% engagement on recent posts` : "") +
        (ig.lastPostAt ? `, last post ${ig.lastPostAt.slice(0, 10)}` : ""),
    p.facebook && `Facebook: ${p.facebook}`,
    p.googleRating != null && `Google rating: ${p.googleRating} (${p.reviewCount ?? "?"} reviews)`,
    p.description && `Description: ${p.description}`,
    p.currentBrands && `Brands noted by our team: ${p.currentBrands}`,
    p.notes && `Internal notes: ${p.notes}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export type IcpEstimate = {
  recognized: boolean;
  answers: IcpAnswers;
  evidence: Record<string, string>;
  summary: string | null;
  city: string | null;
  state: string | null;
  instagram: string | null;
};

const clean = (v: unknown): string | null => (typeof v === "string" ? stripCitations(v).trim() || null : null);

export async function prescoreIcpAI(
  p: Prospect,
  ig: InstagramFacts | null = null,
): Promise<{ ok: true; data: IcpEstimate } | { ok: false; error: string }> {
  try {
    const { raw } = await webResearchJson({
      system: `You qualify cigar lounges and tobacco retailers for Heaven's Leaf, a boutique premium cigar brand, by filling in its Ideal Customer Profile checklist from public information.

Use web search: the business's own website first, then its Google and Yelp listings and reviews, then its Instagram and Facebook.

Checklist (answer with exactly these values):
${CRITERIA_GUIDE}

Rules:
- Answer a criterion ONLY when a search result gives you evidence. No evidence → null. A null is always better than a guess; this score ranks real sales visits.
- "evidence": for every criterion you answered, one short plain sentence naming what you saw and where (e.g. "Website lists a members' lounge with 30 seats"). null where the answer is null.
- premiumFocus: true when the shop centers on premium hand-rolled cigars; false for vape/smoke shops, convenience tobacco, hookah-first venues.
- boutiqueBrands: judge from brands named on their site, menus, posts or reviews. Mass-market only → "None".
- ownerApproachable and staffKnowledge can only come from reviews that talk about the owner or staff. walkInTraffic and demographicsMatch only from clear signals (review volume and content, location type, who the reviews and photos show). Target audience: adult men 30–65 who value conversation, craftsmanship, brotherhood and faith.
- socialPresence: if Instagram stats are provided, use them (followers, how recently they posted, engagement).
- competitorReplace: "High" when they carry few boutique lines or reviews ask for more variety; "Low" when the humidor is already deep in boutique brands.
- If you cannot find the business, set recognized=false and leave every answer null.
- city / state (2-letter) / instagram (full URL): only if a result confirms them; otherwise null.
- summary: one or two plain sentences on fit, for a salesperson. No markdown, no links.`,
      user: facts(p, ig),
      schema: PRESCORE_JSON_SCHEMA,
      name: "icp_prescore",
      tier: "lookup",
      effort: "low",
      contextSize: "medium",
    });
    if (!raw || typeof raw !== "object") return { ok: false, error: "Empty AI response." };
    const r = raw as Record<string, unknown>;
    const recognized = r.recognized === true;
    const rawEvidence = Object.fromEntries(
      Object.entries((r.evidence as Record<string, unknown>) ?? {}).map(([k, v]) => [k, clean(v)]),
    );
    const { answers, evidence } = recognized
      ? answersFromEstimate((r.answers as Record<string, unknown>) ?? {}, rawEvidence)
      : { answers: {}, evidence: {} };
    const state = clean(r.state);
    return {
      ok: true,
      data: {
        recognized,
        answers,
        evidence,
        summary: clean(r.summary),
        city: clean(r.city),
        state: state && /^[A-Za-z]{2}$/.test(state) ? state.toUpperCase() : null,
        instagram: clean(r.instagram),
      },
    };
  } catch (e) {
    return { ok: false, error: webResearchError(e, "ICP pre-score") };
  }
}
