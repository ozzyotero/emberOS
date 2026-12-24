import "server-only";
import { env } from "@/lib/env";
import { googleConfigured, googleFetch } from "@/server/integrations/google-auth";
import type { ParsedImport } from "../parsers";
import { isoDaysAgo, num, toDate, type Built } from "./shared";

/**
 * GA4 Data API + Search Console API → the same shapes the CSV parsers
 * produce (ga4_traffic_acquisition, ga4_pages_and_screens,
 * ga4_demographics, gsc_queries, gsc_pages). Rates are stored as percent
 * numbers (55.2, not 0.552) to match what the CSV exports contain.
 */

const GA4_DAYS = 28;
const GSC_DAYS = 28;
const GSC_LAG_DAYS = 3; // Search Console data lands 2–3 days late

export function ga4Configured(): boolean {
  return googleConfigured() && Boolean(env.GA4_PROPERTY_ID);
}
export function gscConfigured(): boolean {
  return googleConfigured() && Boolean(env.GSC_SITE_URL);
}

// ── GA4 ─────────────────────────────────────────────────────────

type Ga4Row = { dimensionValues?: Array<{ value: string }>; metricValues?: Array<{ value: string }> };
type Ga4Resp = { rows?: Ga4Row[]; rowCount?: number };

async function runReport(dimensions: string[], metrics: string[], orderBy: string, limit: number, extra: object = {}) {
  const prop = env.GA4_PROPERTY_ID!.replace(/^properties\//, "");
  const body = {
    dateRanges: [{ startDate: `${GA4_DAYS}daysAgo`, endDate: "yesterday" }],
    dimensions: dimensions.map((name) => ({ name })),
    metrics: metrics.map((name) => ({ name })),
    orderBys: [{ metric: { metricName: orderBy }, desc: true }],
    limit,
    ...extra,
  };
  const r = await googleFetch<Ga4Resp>(`https://analyticsdata.googleapis.com/v1beta/properties/${prop}:runReport`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return (r.rows ?? []).map((row) => ({
    d: (row.dimensionValues ?? []).map((v) => v.value),
    m: (row.metricValues ?? []).map((v) => num(v.value)),
  }));
}

const ga4Period = () => ({ periodStart: toDate(isoDaysAgo(GA4_DAYS)), periodEnd: toDate(isoDaysAgo(1)) });

export async function buildGa4(): Promise<Built[]> {
  if (!ga4Configured()) return [];
  const period = ga4Period();
  const out: Built[] = [];

  // Traffic acquisition (source / medium) + a daily series for trends.
  const traffic = await runReport(
    ["sessionSourceMedium"],
    ["activeUsers", "newUsers", "sessions", "engagedSessions", "engagementRate", "keyEvents"],
    "sessions",
    20,
  );
  const daily = await runReport(["date"], ["sessions", "activeUsers"], "sessions", 60, { orderBys: [{ dimension: { dimensionName: "date" } }] });
  const trafficEntities = traffic.map((r) => ({
    source: r.d[0] || "(unknown)",
    users: r.m[0], newUsers: r.m[1], sessions: r.m[2], engagedSessions: r.m[3],
    engagementRate: Math.round(r.m[4] * 10000) / 100, conversions: r.m[5],
  }));
  const trafficTotals = trafficEntities.reduce(
    (a, r) => ({
      users: a.users + r.users, sessions: a.sessions + r.sessions, engagedSessions: a.engagedSessions + r.engagedSessions,
      newUsers: a.newUsers + r.newUsers, conversions: a.conversions + r.conversions,
    }),
    { users: 0, sessions: 0, engagedSessions: 0, newUsers: 0, conversions: 0 },
  );
  const trafficImport: ParsedImport = {
    source: "GA4", reportType: "ga4_traffic_acquisition", ...period,
    rowCount: trafficEntities.length, totals: trafficTotals,
    timeseries: daily
      .map((r) => ({ date: `${r.d[0].slice(0, 4)}-${r.d[0].slice(4, 6)}-${r.d[0].slice(6, 8)}`, sessions: r.m[0], users: r.m[1] }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    topEntities: trafficEntities, warnings: [],
  };
  out.push({ parsed: trafficImport, filename: "ga4:traffic-acquisition" });

  // Pages and screens.
  const pages = await runReport(["pagePath", "pageTitle"], ["screenPageViews", "activeUsers", "userEngagementDuration"], "screenPageViews", 20);
  const pageEntities = pages.map((r) => ({
    path: r.d[0] ?? "", title: r.d[1] ?? "", views: r.m[0], users: r.m[1],
    avgEngagementTime: r.m[1] > 0 ? Math.round(r.m[2] / r.m[1]) : 0,
  }));
  out.push({
    parsed: {
      source: "GA4", reportType: "ga4_pages_and_screens", ...period,
      rowCount: pageEntities.length,
      totals: pageEntities.reduce((a, r) => ({ views: a.views + r.views, users: a.users + r.users }), { views: 0, users: 0 }),
      timeseries: [], topEntities: pageEntities, warnings: [],
    },
    filename: "ga4:pages-and-screens",
  });

  // Demographics (country).
  const countries = await runReport(["country"], ["activeUsers", "newUsers", "engagementRate"], "activeUsers", 30);
  const countryEntities = countries.map((r) => ({
    country: r.d[0] || "Unknown", users: r.m[0], newUsers: r.m[1], engagementRate: Math.round(r.m[2] * 10000) / 100,
  }));
  out.push({
    parsed: {
      source: "GA4", reportType: "ga4_demographics", ...period,
      rowCount: countryEntities.length,
      totals: { users: countryEntities.reduce((a, r) => a + r.users, 0) },
      timeseries: [], topEntities: countryEntities, warnings: [],
    },
    filename: "ga4:demographics",
  });
  return out;
}

// ── Search Console ───────────────────────────────────────────────

type GscRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };

async function gscQuery(dimension: "query" | "page", rowLimit: number) {
  const site = encodeURIComponent(env.GSC_SITE_URL!);
  const r = await googleFetch<{ rows?: GscRow[] }>(`https://www.googleapis.com/webmasters/v3/sites/${site}/searchAnalytics/query`, {
    method: "POST",
    body: JSON.stringify({ startDate: isoDaysAgo(GSC_DAYS + GSC_LAG_DAYS), endDate: isoDaysAgo(GSC_LAG_DAYS), dimensions: [dimension], rowLimit }),
  });
  return r.rows ?? [];
}

export async function buildGsc(): Promise<Built[]> {
  if (!gscConfigured()) return [];
  const period = { periodStart: toDate(isoDaysAgo(GSC_DAYS + GSC_LAG_DAYS)), periodEnd: toDate(isoDaysAgo(GSC_LAG_DAYS)) };
  const out: Built[] = [];

  for (const dim of ["query", "page"] as const) {
    const rows = await gscQuery(dim, 50);
    const entities = rows.map((r) => ({
      [dim]: r.keys[0] ?? "",
      clicks: num(r.clicks), impressions: num(r.impressions),
      ctr: Math.round(num(r.ctr) * 10000) / 100, position: Math.round(num(r.position) * 10) / 10,
    }));
    const totals = entities.reduce(
      (a, r) => ({ clicks: a.clicks + r.clicks, impressions: a.impressions + r.impressions }),
      { clicks: 0, impressions: 0 },
    );
    out.push({
      parsed: {
        source: "GSC", reportType: dim === "query" ? "gsc_queries" : "gsc_pages", ...period,
        rowCount: entities.length,
        totals: dim === "query" ? { ...totals, avgCtr: totals.impressions > 0 ? totals.clicks / totals.impressions : 0 } : totals,
        timeseries: [], topEntities: entities, warnings: [],
      },
      filename: `gsc:${dim === "query" ? "queries" : "pages"}`,
    });
  }
  return out;
}
