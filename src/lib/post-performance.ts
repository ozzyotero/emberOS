/**
 * What's working on our own Instagram — pure math, no network.
 *
 * The Meta client fetches posts + insights; this turns them into the
 * comparisons a person actually acts on: which format, which day, which
 * time of day, and which hashtags earn more than the account's average.
 */

export type PostFormat = "Reel" | "Carousel" | "Photo";

export type PostMetric = {
  id: string;
  caption: string;
  format: PostFormat;
  /** ISO timestamp of when it was published */
  postedAt: string;
  permalink: string | null;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  reach: number;
  views: number;
};

/** Where Heaven's Leaf's audience lives — used to bucket posting times. */
export const BRAND_TIMEZONE = "America/New_York";

/** A bucket needs this many posts before we call it a pattern. */
export const MIN_BUCKET_POSTS = 3;

/** A bucket must beat the account average by this many percent to be called "best". */
export const MIN_BEST_LIFT = 10;

export function engagementOf(p: PostMetric): number {
  return p.likes + p.comments + p.saves + p.shares;
}

export type Bucket = {
  key: string;
  label: string;
  posts: number;
  avgReach: number;
  avgEngagement: number;
  /** Interactions ÷ reach across the bucket, as a percent. Null when reach is unknown. */
  engagementRate: number | null;
  /** Avg engagement vs the account average, as a percent (+35 = 35% better). */
  lift: number;
  /** True once the bucket has enough posts to trust. */
  reliable: boolean;
};

export type HashtagStat = { tag: string; posts: number; avgEngagement: number; lift: number };

export type PostAnalysis = {
  postCount: number;
  windowStart: string | null;
  windowEnd: string | null;
  postsPerWeek: number;
  overall: { avgReach: number; avgEngagement: number; engagementRate: number | null };
  byFormat: Bucket[];
  byWeekday: Bucket[];
  byDaypart: Bucket[];
  hashtags: HashtagStat[];
  topPosts: PostMetric[];
  weakPosts: PostMetric[];
  best: { format: Bucket | null; weekday: Bucket | null; daypart: Bucket | null };
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const WEEKDAY_LABEL: Record<string, string> = {
  Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday",
};

export const DAYPARTS = [
  { key: "morning", label: "Morning (5–11am)", from: 5, to: 11 },
  { key: "midday", label: "Midday (11am–2pm)", from: 11, to: 14 },
  { key: "afternoon", label: "Afternoon (2–6pm)", from: 14, to: 18 },
  { key: "evening", label: "Evening (6–10pm)", from: 18, to: 22 },
  { key: "late", label: "Late night (10pm–5am)", from: 22, to: 29 },
] as const;

/** Weekday + hour of a timestamp as the audience experienced it. */
export function localParts(iso: string, timeZone = BRAND_TIMEZONE): { weekday: string; hour: number } | null {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", hour: "numeric", hourCycle: "h23",
  }).formatToParts(d);
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "";
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? NaN);
  if (!weekday || !Number.isFinite(hour)) return null;
  return { weekday, hour: hour % 24 };
}

export function daypartOf(hour: number): (typeof DAYPARTS)[number] {
  const h = hour < 5 ? hour + 24 : hour;
  return DAYPARTS.find((d) => h >= d.from && h < d.to) ?? DAYPARTS[DAYPARTS.length - 1]!;
}

export function hashtagsOf(caption: string): string[] {
  const found = caption.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  return [...new Set(found.map((t) => t.toLowerCase()))];
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function rate(posts: PostMetric[]): number | null {
  const reach = posts.reduce((s, p) => s + p.reach, 0);
  if (reach <= 0) return null;
  return round1((posts.reduce((s, p) => s + engagementOf(p), 0) / reach) * 100);
}

function liftOf(value: number, baseline: number): number {
  return baseline > 0 ? Math.round((value / baseline - 1) * 100) : 0;
}

function bucket(key: string, label: string, posts: PostMetric[], baseline: number): Bucket {
  const avgEngagement = avg(posts.map(engagementOf));
  return {
    key,
    label,
    posts: posts.length,
    avgReach: Math.round(avg(posts.map((p) => p.reach))),
    avgEngagement: round1(avgEngagement),
    engagementRate: rate(posts),
    lift: liftOf(avgEngagement, baseline),
    reliable: posts.length >= MIN_BUCKET_POSTS,
  };
}

function groupBy<T>(items: T[], keyOf: (t: T) => string | null): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = keyOf(it);
    if (k == null) continue;
    const list = m.get(k);
    if (list) list.push(it);
    else m.set(k, [it]);
  }
  return m;
}

/** Best reliable bucket — and only if it clearly beats the average, not by noise. */
function bestOf(buckets: Bucket[]): Bucket | null {
  const ok = buckets.filter((b) => b.reliable && b.lift >= MIN_BEST_LIFT);
  if (ok.length === 0) return null;
  return ok.reduce((a, b) => (b.avgEngagement > a.avgEngagement ? b : a));
}

export function analyzePosts(posts: PostMetric[], timeZone = BRAND_TIMEZONE): PostAnalysis {
  const valid = posts.filter((p) => !isNaN(new Date(p.postedAt).getTime()));
  const sorted = [...valid].sort((a, b) => a.postedAt.localeCompare(b.postedAt));
  const baseline = avg(valid.map(engagementOf));

  const first = sorted[0]?.postedAt ?? null;
  const last = sorted[sorted.length - 1]?.postedAt ?? null;
  const spanDays = first && last ? Math.max(1, (Date.parse(last) - Date.parse(first)) / 86_400_000) : 0;
  const postsPerWeek = spanDays > 0 && valid.length > 1 ? round1((valid.length / spanDays) * 7) : valid.length;

  const formats = groupBy(valid, (p) => p.format);
  const byFormat = [...formats.entries()]
    .map(([k, list]) => bucket(k, k === "Photo" ? "Photos" : `${k}s`, list, baseline))
    .sort((a, b) => b.avgEngagement - a.avgEngagement);

  const days = groupBy(valid, (p) => localParts(p.postedAt, timeZone)?.weekday ?? null);
  const byWeekday = WEEKDAYS.filter((d) => days.has(d)).map((d) => bucket(d, WEEKDAY_LABEL[d]!, days.get(d)!, baseline));

  const parts = groupBy(valid, (p) => {
    const lp = localParts(p.postedAt, timeZone);
    return lp ? daypartOf(lp.hour).key : null;
  });
  const byDaypart = DAYPARTS.filter((d) => parts.has(d.key)).map((d) => bucket(d.key, d.label, parts.get(d.key)!, baseline));

  const tagPosts = new Map<string, PostMetric[]>();
  for (const p of valid) {
    for (const t of hashtagsOf(p.caption)) {
      const list = tagPosts.get(t);
      if (list) list.push(p);
      else tagPosts.set(t, [p]);
    }
  }
  const hashtags = [...tagPosts.entries()]
    .filter(([, list]) => list.length >= MIN_BUCKET_POSTS)
    .map(([tag, list]) => {
      const a = avg(list.map(engagementOf));
      return { tag, posts: list.length, avgEngagement: round1(a), lift: liftOf(a, baseline) };
    })
    .sort((a, b) => b.avgEngagement - a.avgEngagement)
    .slice(0, 12);

  const ranked = [...valid].sort((a, b) => engagementOf(b) - engagementOf(a) || b.reach - a.reach);
  const topPosts = ranked.slice(0, 5);
  const weakPosts = ranked.length > 8 ? ranked.slice(-3).reverse() : [];

  return {
    postCount: valid.length,
    windowStart: first,
    windowEnd: last,
    postsPerWeek,
    overall: {
      avgReach: Math.round(avg(valid.map((p) => p.reach))),
      avgEngagement: round1(baseline),
      engagementRate: rate(valid),
    },
    byFormat,
    byWeekday,
    byDaypart,
    hashtags,
    topPosts,
    weakPosts,
    best: { format: bestOf(byFormat), weekday: bestOf(byWeekday), daypart: bestOf(byDaypart) },
  };
}

/** "+35%" / "−12%" / "avg" for a lift value. */
export function fmtLift(lift: number): string {
  if (lift === 0) return "avg";
  return `${lift > 0 ? "+" : "−"}${Math.abs(lift)}%`;
}
