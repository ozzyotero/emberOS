"use server";

import { z } from "zod";
import { requireUser } from "@/server/auth";
import { env } from "@/lib/env";
import { webResearchJson, webResearchError, type JsonSchema } from "@/server/ai/web-research";
import { stripCitations } from "@/server/social/scout-parse";

/**
 * AI-assisted business lookup: given a business name (and optional
 * city/state hint), OpenAI searches the live web for the business's
 * address and contact details. Results are SUGGESTIONS — the UI shows
 * them for the user to confirm before anything is saved. Listings can
 * be out of date, so the model self-reports confidence and nothing is
 * auto-filled without confirmation.
 */

export type BusinessLookupResult =
  | {
      ok: true;
      suggestion: {
        businessName: string;
        street: string | null;
        city: string | null;
        state: string | null;
        zipCode: string | null;
        country: string | null;
        phone: string | null;
        website: string | null;
        confidence: "high" | "medium" | "low";
        note: string | null;
      };
    }
  | { ok: false; error: string };

const ResponseSchema = z.object({
  found: z.boolean(),
  businessName: z.string().nullish(),
  street: z.string().nullish(),
  city: z.string().nullish(),
  state: z.string().nullish(),
  zipCode: z.string().nullish(),
  country: z.string().nullish(),
  phone: z.string().nullish(),
  website: z.string().nullish(),
  confidence: z.enum(["high", "medium", "low"]).default("low"),
  note: z.string().nullish(),
});

const nullableString = { type: ["string", "null"] };
const LOOKUP_JSON_SCHEMA: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    found: { type: "boolean" },
    businessName: nullableString,
    street: nullableString,
    city: nullableString,
    state: nullableString,
    zipCode: nullableString,
    country: nullableString,
    phone: nullableString,
    website: nullableString,
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    note: nullableString,
  },
  required: ["found", "businessName", "street", "city", "state", "zipCode", "country", "phone", "website", "confidence", "note"],
};

export async function lookupBusinessInfo(
  name: string,
  locationHint?: string,
): Promise<BusinessLookupResult> {
  await requireUser();
  if (!env.OPENAI_API_KEY) {
    return { ok: false, error: "OpenAI is not configured." };
  }
  const query = name.trim();
  if (query.length < 3) {
    return { ok: false, error: "Type at least 3 characters of the business name." };
  }

  let raw: unknown;
  try {
    ({ raw } = await webResearchJson({
      system: `You help a cigar wholesale sales team fill in customer records. Given a business name (usually a cigar shop, lounge, or distributor in the USA), use web search to find its current address and contact info — prefer the business's own website, then Google/Yelp listings.

Rules:
- Only report what a search result confirms. NEVER invent street numbers, phone numbers or URLs — null is better than a guess.
- If several businesses share the name, pick the one matching the location hint (or the most prominent) and say so in "note".
- If you can't find it, return found=false with a short "note".
- "confidence": high = confirmed on the business's own site or two listings that agree; medium = one listing; low = uncertain match.
- US states as 2-letter codes. Phone as (XXX) XXX-XXXX. "note" is one short plain-text sentence naming where the info came from.`,
      user: locationHint ? `Business: ${query}\nLocation hint: ${locationHint}` : `Business: ${query}`,
      schema: LOOKUP_JSON_SCHEMA,
      name: "business_lookup",
      tier: "lookup",
      effort: "low",
      contextSize: "low",
    }));
  } catch (e) {
    // Surface the real reason (bad key, quota, network) instead of a
    // silent server-action crash the form can't display.
    return { ok: false, error: webResearchError(e, "AI lookup") };
  }

  if (!raw) return { ok: false, error: "No response from AI." };

  let parsed: z.infer<typeof ResponseSchema>;
  try {
    parsed = ResponseSchema.parse(raw);
  } catch {
    return { ok: false, error: "AI returned an unexpected format — try again." };
  }
  const clean = (v: string | null | undefined) => (v ? stripCitations(v) || null : null);

  if (!parsed.found) {
    return {
      ok: false,
      error:
        clean(parsed.note) ??
        "Couldn't find that business. Fill the address in manually.",
    };
  }

  return {
    ok: true,
    suggestion: {
      businessName: parsed.businessName ?? query,
      street: clean(parsed.street),
      city: clean(parsed.city),
      state: clean(parsed.state),
      zipCode: clean(parsed.zipCode),
      country: parsed.country ?? "USA",
      phone: clean(parsed.phone),
      website: clean(parsed.website),
      confidence: parsed.confidence,
      note: clean(parsed.note),
    },
  };
}
