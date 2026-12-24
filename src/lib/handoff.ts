"use client";

/**
 * Cross-page client handoff via sessionStorage.
 *
 * Used to pass content between pages without round-tripping through the
 * database. Keys auto-clear on consumption.
 */

const STUDIO_KEY = "emberos.handoff.studio";

/**
 * Hand off a top-performing piece into the Studio as creative inspiration.
 * The Studio reads this on mount, pre-fills the topic field, and shows an
 * "Inspired by" banner.
 */
export type StudioHandoff = {
  inspiration: string; // the original content text (caption, query, page title)
  sourceLabel: string; // "Top Instagram post · 1.4k engagement"
  suggestedType?: string; // ContentTypeKey hint
  /** Use this as the Studio topic verbatim instead of the "in the spirit of" wrapper. */
  topic?: string;
};

export function setStudioHandoff(payload: StudioHandoff) {
  try {
    sessionStorage.setItem(STUDIO_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function consumeStudioHandoff(): StudioHandoff | null {
  try {
    const raw = sessionStorage.getItem(STUDIO_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(STUDIO_KEY);
    return JSON.parse(raw) as StudioHandoff;
  } catch {
    return null;
  }
}
