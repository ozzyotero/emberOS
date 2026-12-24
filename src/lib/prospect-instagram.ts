/**
 * Instagram numbers for a prospect, pulled from Meta's business discovery
 * and kept inside `Prospect.aiEnrichment` under a reserved key.
 */

export const IG_STATS_KEY = "instagramStats";

export type ProspectIgStats = {
  handle: string;
  followers: number | null;
  posts: number | null;
  /** Avg (likes + comments) on recent posts ÷ followers, percent */
  engagementRate: number | null;
  avgLikes: number | null;
  lastPostAt: string | null;
  fetchedAt: string;
};

const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export function readIgStats(aiEnrichment: unknown): ProspectIgStats | null {
  if (!aiEnrichment || typeof aiEnrichment !== "object" || Array.isArray(aiEnrichment)) return null;
  const s = (aiEnrichment as Record<string, unknown>)[IG_STATS_KEY];
  if (!s || typeof s !== "object" || Array.isArray(s)) return null;
  const o = s as Record<string, unknown>;
  if (typeof o.handle !== "string" || typeof o.fetchedAt !== "string") return null;
  return {
    handle: o.handle,
    followers: numOrNull(o.followers),
    posts: numOrNull(o.posts),
    engagementRate: numOrNull(o.engagementRate),
    avgLikes: numOrNull(o.avgLikes),
    lastPostAt: strOrNull(o.lastPostAt),
    fetchedAt: o.fetchedAt,
  };
}

/** Merge stats into whatever enrichment JSON is already stored. */
export function withIgStats(aiEnrichment: unknown, stats: ProspectIgStats): Record<string, unknown> {
  const base =
    aiEnrichment && typeof aiEnrichment === "object" && !Array.isArray(aiEnrichment)
      ? (aiEnrichment as Record<string, unknown>)
      : {};
  return { ...base, [IG_STATS_KEY]: stats };
}

/** Whole days since the last post, or null when unknown. */
export function daysSincePost(stats: ProspectIgStats, now = new Date()): number | null {
  if (!stats.lastPostAt) return null;
  const t = Date.parse(stats.lastPostAt);
  if (isNaN(t)) return null;
  return Math.max(0, Math.floor((now.getTime() - t) / 86_400_000));
}
