import "server-only";
import { env } from "@/lib/env";
import { facebookPageConfigured, instagramConfigured, metaGet } from "@/server/integrations/meta";
import type { ParsedImport } from "../parsers";
import { isoDaysAgo, mapLimit, num, toDate, type Built } from "./shared";

/**
 * Meta Graph → the same shapes the Business Suite CSV parsers produce:
 *   instagram_content / facebook_content  (per-post, last ~50 posts)
 *   instagram_overview / facebook_overview (daily reach, last 30 days)
 *
 * Metric availability on Graph shifts between versions and media types, so
 * every insights call tries a preferred metric set and falls back to a
 * smaller one. Posts still land with likes/comments even when insights
 * are refused.
 */

const WINDOW_DAYS = 30;
const POST_LIMIT = 50;
const CONCURRENCY = 8;

type InsightValue = { name: string; values?: Array<{ value: number | Record<string, number>; end_time?: string }> };
type InsightsResp = { data: InsightValue[] };

function flatInsights(resp: InsightsResp): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of resp.data ?? []) {
    const v = d.values?.[0]?.value;
    out[d.name] = typeof v === "number" ? v : v ? Object.values(v).reduce((a, b) => a + num(b), 0) : 0;
  }
  return out;
}

/** Try each metric set in order; return the first that Graph accepts. */
async function insightsWithFallback(path: string, metricSets: string[][], extra: Record<string, string> = {}) {
  for (const metrics of metricSets) {
    const r = await metaGet<InsightsResp>(path, { metric: metrics.join(","), ...extra });
    if (r.ok) return flatInsights(r.value);
  }
  return {};
}

function dailySeries(resp: InsightsResp | null, metric: string): Map<string, number> {
  const out = new Map<string, number>();
  const d = resp?.data?.find((x) => x.name === metric) ?? resp?.data?.[0];
  for (const v of d?.values ?? []) {
    // end_time is the end of the day bucket; the bucket's day is the day before.
    const end = v.end_time ? new Date(v.end_time) : null;
    if (!end) continue;
    end.setUTCDate(end.getUTCDate() - 1);
    out.set(end.toISOString().slice(0, 10), typeof v.value === "number" ? v.value : 0);
  }
  return out;
}

function contentImport(
  source: "INSTAGRAM" | "FACEBOOK",
  posts: Array<{
    postId: string; type: string; caption: string; publishedAt: string; permalink: string;
    reach: number; impressions: number; reactions: number; comments: number; shares: number; saves: number;
  }>,
  warnings: string[],
): ParsedImport {
  const entities = posts.map((p) => {
    const totalEngagement = p.reactions + p.comments + p.shares + p.saves;
    const engagementRate = p.reach > 0 ? totalEngagement / p.reach : p.impressions > 0 ? totalEngagement / p.impressions : 0;
    return { ...p, totalEngagement, engagementRate };
  });
  entities.sort((a, b) => b.totalEngagement - a.totalEngagement);
  const totals = entities.reduce(
    (acc, r) => ({
      reach: acc.reach + r.reach, impressions: acc.impressions + r.impressions, reactions: acc.reactions + r.reactions,
      comments: acc.comments + r.comments, shares: acc.shares + r.shares, saves: acc.saves + r.saves,
    }),
    { reach: 0, impressions: 0, reactions: 0, comments: 0, shares: 0, saves: 0 },
  );
  const dayMap = new Map<string, { date: string; posts: number; reach: number; engagement: number }>();
  for (const e of entities) {
    const d = e.publishedAt.slice(0, 10);
    const cur = dayMap.get(d) ?? { date: d, posts: 0, reach: 0, engagement: 0 };
    cur.posts += 1; cur.reach += e.reach; cur.engagement += e.totalEngagement;
    dayMap.set(d, cur);
  }
  const timeseries = [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date));
  return {
    source,
    reportType: source === "INSTAGRAM" ? "instagram_content" : "facebook_content",
    periodStart: toDate(timeseries[0]?.date),
    periodEnd: toDate(timeseries[timeseries.length - 1]?.date),
    rowCount: posts.length,
    totals,
    timeseries,
    topEntities: entities.slice(0, 30),
    warnings,
  };
}

function overviewImport(
  source: "INSTAGRAM" | "FACEBOOK",
  reach: Map<string, number>,
  impressions: Map<string, number>,
  followers: number,
  warnings: string[],
): ParsedImport {
  const days = [...new Set([...reach.keys(), ...impressions.keys()])].sort();
  const timeseries = days.map((date) => ({
    date, reach: reach.get(date) ?? 0, impressions: impressions.get(date) ?? 0, followers, profileViews: 0, websiteClicks: 0,
  }));
  const totals = timeseries.reduce(
    (acc, r) => ({ reach: acc.reach + r.reach, impressions: acc.impressions + r.impressions, profileViews: 0, websiteClicks: 0 }),
    { reach: 0, impressions: 0, profileViews: 0, websiteClicks: 0 },
  );
  return {
    source,
    reportType: source === "INSTAGRAM" ? "instagram_overview" : "facebook_overview",
    periodStart: toDate(days[0]),
    periodEnd: toDate(days[days.length - 1]),
    rowCount: timeseries.length,
    totals,
    timeseries,
    topEntities: [],
    warnings,
  };
}

// ── Instagram ────────────────────────────────────────────────────

type IgMedia = {
  id: string; caption?: string; media_type: string; media_product_type?: string; permalink?: string;
  timestamp: string; like_count?: number; comments_count?: number;
};

export async function buildInstagram(): Promise<Built[]> {
  if (!instagramConfigured()) return [];
  const igId = env.META_INSTAGRAM_BUSINESS_ID!;
  const warnings: string[] = [];
  const out: Built[] = [];

  const media = await metaGet<{ data: IgMedia[] }>(`/${igId}/media`, {
    fields: "id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count",
    limit: String(POST_LIMIT),
  });
  if (!media.ok) throw new Error(`Instagram media: ${media.error.message}`);

  let insightsRefused = 0;
  const posts = await mapLimit(media.value.data, CONCURRENCY, async (m) => {
    const ins = await insightsWithFallback(`/${m.id}/insights`, [
      ["reach", "views", "saved", "shares", "likes", "comments"],
      ["reach", "saved", "likes", "comments"],
      ["reach"],
    ]);
    if (!("reach" in ins)) insightsRefused++;
    return {
      postId: m.id,
      type: m.media_product_type === "REELS" ? "Reel" : m.media_type === "CAROUSEL_ALBUM" ? "Carousel" : "Post",
      caption: (m.caption ?? "").slice(0, 200),
      publishedAt: m.timestamp.slice(0, 10),
      permalink: m.permalink ?? "",
      reach: num(ins.reach),
      impressions: num(ins.views ?? ins.impressions),
      reactions: num(ins.likes ?? m.like_count),
      comments: num(ins.comments ?? m.comments_count),
      shares: num(ins.shares),
      saves: num(ins.saved),
    };
  });
  if (insightsRefused > 0) warnings.push(`${insightsRefused} post(s) returned no insights — likes/comments only.`);
  out.push({ parsed: contentImport("INSTAGRAM", posts, warnings), filename: "graph:instagram/media" });

  // Account overview: daily reach over the window (+ follower count as a constant column).
  const since = Math.floor(Date.parse(`${isoDaysAgo(WINDOW_DAYS)}T00:00:00Z`) / 1000);
  const until = Math.floor(Date.parse(`${isoDaysAgo(0)}T00:00:00Z`) / 1000);
  const daily = await metaGet<InsightsResp>(`/${igId}/insights`, {
    metric: "reach", period: "day", since: String(since), until: String(until),
  });
  const acct = await metaGet<{ followers_count?: number }>(`/${igId}`, { fields: "followers_count" });
  if (daily.ok) {
    out.push({
      parsed: overviewImport("INSTAGRAM", dailySeries(daily.value, "reach"), new Map(), num(acct.ok ? acct.value.followers_count : 0), []),
      filename: "graph:instagram/insights",
    });
  } else {
    out.push({
      parsed: { ...contentImport("INSTAGRAM", [], []), reportType: "instagram_overview", warnings: [daily.error.message] },
      filename: "graph:instagram/insights",
    });
  }
  return out;
}

// ── Facebook Page ────────────────────────────────────────────────

type FbPost = {
  id: string; message?: string; created_time: string; permalink_url?: string; status_type?: string;
  shares?: { count?: number }; likes?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } };
};

export async function buildFacebook(): Promise<Built[]> {
  if (!facebookPageConfigured()) return [];
  const pageId = env.META_FACEBOOK_PAGE_ID!;
  const warnings: string[] = [];
  const out: Built[] = [];

  const feed = await metaGet<{ data: FbPost[] }>(`/${pageId}/posts`, {
    fields: "id,message,created_time,permalink_url,status_type,shares,likes.summary(true).limit(0),comments.summary(true).limit(0)",
    limit: String(POST_LIMIT),
  });
  if (!feed.ok) throw new Error(`Facebook posts: ${feed.error.message}`);

  let insightsRefused = 0;
  const posts = await mapLimit(feed.value.data, CONCURRENCY, async (p) => {
    const ins = await insightsWithFallback(`/${p.id}/insights`, [
      ["post_impressions_unique", "post_impressions", "post_clicks"],
      ["post_impressions_unique", "post_impressions"],
      ["post_impressions"],
    ]);
    if (!("post_impressions" in ins) && !("post_impressions_unique" in ins)) insightsRefused++;
    return {
      postId: p.id,
      type: p.status_type ?? "Post",
      caption: (p.message ?? "").slice(0, 200),
      publishedAt: p.created_time.slice(0, 10),
      permalink: p.permalink_url ?? "",
      reach: num(ins.post_impressions_unique),
      impressions: num(ins.post_impressions),
      reactions: num(p.likes?.summary?.total_count),
      comments: num(p.comments?.summary?.total_count),
      shares: num(p.shares?.count),
      saves: 0,
    };
  });
  if (insightsRefused > 0) warnings.push(`${insightsRefused} post(s) returned no insights — reactions/comments only.`);
  out.push({ parsed: contentImport("FACEBOOK", posts, warnings), filename: "graph:facebook/posts" });

  const since = Math.floor(Date.parse(`${isoDaysAgo(WINDOW_DAYS)}T00:00:00Z`) / 1000);
  const until = Math.floor(Date.parse(`${isoDaysAgo(0)}T00:00:00Z`) / 1000);
  const common = { period: "day", since: String(since), until: String(until) };
  const reachResp = await metaGet<InsightsResp>(`/${pageId}/insights`, { metric: "page_impressions_unique", ...common });
  const imprResp = await metaGet<InsightsResp>(`/${pageId}/insights`, { metric: "page_impressions", ...common });
  const page = await metaGet<{ followers_count?: number; fan_count?: number }>(`/${pageId}`, { fields: "followers_count,fan_count" });
  const ovWarnings: string[] = [];
  if (!reachResp.ok) ovWarnings.push(`Daily reach unavailable: ${reachResp.error.message}`);
  if (!imprResp.ok) ovWarnings.push(`Daily impressions unavailable: ${imprResp.error.message}`);
  out.push({
    parsed: overviewImport(
      "FACEBOOK",
      dailySeries(reachResp.ok ? reachResp.value : null, "page_impressions_unique"),
      dailySeries(imprResp.ok ? imprResp.value : null, "page_impressions"),
      num(page.ok ? page.value.followers_count ?? page.value.fan_count : 0),
      ovWarnings,
    ),
    filename: "graph:facebook/insights",
  });
  return out;
}
