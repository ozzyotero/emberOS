import "server-only";
import { unstable_cache } from "next/cache";
import { env } from "@/lib/env";
import { instagramConfigured, metaGet } from "@/server/integrations/meta";
import { mapLimit, num } from "@/server/analytics/sync/shared";
import type { PostFormat, PostMetric } from "@/lib/post-performance";

/**
 * Our own Instagram posts with per-post insights (reach, views, saves,
 * shares) — the raw material for "what's working" and post ideas.
 */

export const OWN_POSTS_TAG = "own-instagram-posts";
export const OWN_POSTS_LIMIT = 50;
const CONCURRENCY = 8;

type GraphMedia = {
  id: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  permalink?: string;
  timestamp: string;
  like_count?: number;
  comments_count?: number;
};
type InsightsResp = { data?: Array<{ name: string; values?: Array<{ value: unknown }> }> };

// Graph refuses the whole call if one metric doesn't apply to a media type,
// so fall back to smaller sets rather than losing the post.
const METRIC_SETS = [
  ["reach", "views", "saved", "shares", "likes", "comments"],
  ["reach", "saved", "likes", "comments"],
  ["reach"],
];

async function insightsFor(mediaId: string): Promise<Record<string, number> | null> {
  for (const metrics of METRIC_SETS) {
    const r = await metaGet<InsightsResp>(`/${mediaId}/insights`, { metric: metrics.join(",") });
    if (!r.ok) continue;
    const out: Record<string, number> = {};
    for (const d of r.value.data ?? []) out[d.name] = num(d.values?.[0]?.value);
    return out;
  }
  return null;
}

function formatOf(m: GraphMedia): PostFormat {
  if (m.media_product_type === "REELS" || m.media_type === "VIDEO") return "Reel";
  if (m.media_type === "CAROUSEL_ALBUM") return "Carousel";
  return "Photo";
}

export type OwnPosts = {
  posts: PostMetric[];
  /** Posts Meta returned no insights for (likes/comments only). */
  withoutInsights: number;
  fetchedAt: string;
};

export type OwnPostsResult = ({ ok: true } & OwnPosts) | { ok: false; error: string };

export async function fetchOwnPosts(limit = OWN_POSTS_LIMIT): Promise<OwnPostsResult> {
  if (!instagramConfigured()) return { ok: false, error: "Instagram isn't connected yet." };
  const igId = env.META_INSTAGRAM_BUSINESS_ID!;
  const media = await metaGet<{ data?: GraphMedia[] }>(`/${igId}/media`, {
    fields: "id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count",
    limit: String(limit),
  });
  if (!media.ok) return { ok: false, error: `Instagram: ${media.error.message}` };

  let withoutInsights = 0;
  const posts = await mapLimit(media.value.data ?? [], CONCURRENCY, async (m): Promise<PostMetric> => {
    const ins = await insightsFor(m.id);
    if (!ins) withoutInsights++;
    return {
      id: m.id,
      caption: m.caption ?? "",
      format: formatOf(m),
      postedAt: m.timestamp,
      permalink: m.permalink ?? null,
      likes: num(ins?.likes ?? m.like_count),
      comments: num(ins?.comments ?? m.comments_count),
      saves: num(ins?.saved),
      shares: num(ins?.shares),
      reach: num(ins?.reach),
      views: num(ins?.views),
    };
  });
  return { ok: true, posts, withoutInsights, fetchedAt: new Date().toISOString() };
}

/** Cached for an hour — 50 posts is ~51 Graph calls. Failures are not cached. */
const cached = unstable_cache(
  async () => {
    const r = await fetchOwnPosts();
    if (!r.ok) throw new Error(r.error);
    return { posts: r.posts, withoutInsights: r.withoutInsights, fetchedAt: r.fetchedAt };
  },
  ["own-instagram-posts-v1"],
  { revalidate: 3600, tags: [OWN_POSTS_TAG] },
);

export async function loadOwnPosts(): Promise<OwnPostsResult> {
  if (!instagramConfigured()) return { ok: false, error: "Instagram isn't connected yet." };
  try {
    return { ok: true, ...(await cached()) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't load Instagram posts." };
  }
}
