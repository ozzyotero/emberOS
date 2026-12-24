/**
 * Scouting funnel — pure aggregation, no database.
 *
 * Prospects only store their CURRENT stage, so "how far did this account
 * get" is inferred from the stage plus hard evidence (logged contact,
 * sample drops, invoices). A LOST prospect keeps credit for the steps the
 * evidence shows it reached.
 */
import { ICP_RANGES } from "@/lib/icp";

export const PIPELINE_ORDER = [
  "LEAD",
  "QUALIFIED",
  "CONTACTED",
  "MEETING_SCHEDULED",
  "MEETING_COMPLETED",
  "SAMPLES_DELIVERED",
  "NEGOTIATION",
  "FIRST_ORDER",
  "ACTIVE_CUSTOMER",
  "VIP_CUSTOMER",
] as const;

/** Position in the pipeline; -1 for LOST or anything unknown. */
export function stageIndex(stage: string): number {
  return (PIPELINE_ORDER as readonly string[]).indexOf(stage);
}

const at = (stage: (typeof PIPELINE_ORDER)[number]) => stageIndex(stage);

export type FunnelProspect = {
  stage: string;
  tags: string[];
  state: string | null;
  icpScore: number | null;
  /** A call/meeting/email/text/visit was logged, or a last-contact date is set */
  contacted: boolean;
  /** Sample drops on record (ProspectSample rows or a SAMPLE activity) */
  sampleCount: number;
  /** Invoices (not draft/cancelled) for the customer this prospect became */
  saleCount: number;
  revenue: number;
};

export const FUNNEL_STEPS = ["found", "contacted", "sampled", "ordered", "reordered"] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];

export const STEP_LABEL: Record<FunnelStep, string> = {
  found: "Found",
  contacted: "Contacted",
  sampled: "Sampled",
  ordered: "Ordered",
  reordered: "Reordered",
};

export type FunnelCounts = Record<FunnelStep, number> & { revenue: number };

/** Which steps one prospect has reached. */
export function stepsReached(p: FunnelProspect): Record<FunnelStep, boolean> {
  const i = stageIndex(p.stage);
  const reordered = p.saleCount >= 2 || i >= at("ACTIVE_CUSTOMER");
  const ordered = reordered || p.saleCount >= 1 || i >= at("FIRST_ORDER");
  const sampled = p.sampleCount > 0 || i === at("SAMPLES_DELIVERED") || i === at("NEGOTIATION");
  // Nobody gets samples or places an order without having been contacted
  const contacted = p.contacted || sampled || ordered || i >= at("CONTACTED");
  return { found: true, contacted, sampled, ordered, reordered };
}

function emptyCounts(): FunnelCounts {
  return { found: 0, contacted: 0, sampled: 0, ordered: 0, reordered: 0, revenue: 0 };
}

function add(c: FunnelCounts, p: FunnelProspect) {
  const r = stepsReached(p);
  for (const step of FUNNEL_STEPS) if (r[step]) c[step]++;
  c.revenue += p.revenue;
}

/** Where the prospect came from, read off the tags each entry path sets. */
export function sourceOf(tags: string[]): string {
  const t = new Set(tags.map((x) => x.toLowerCase()));
  if (t.has("ai-scout")) return "AI scout";
  if (t.has("lounge-finder")) return "Lounge Finder";
  if (t.has("instagram-mention") || t.has("instagram-lookup")) return "Instagram";
  if (t.has("screenshot")) return "Screenshot scan";
  return "Manual / import";
}

export function icpBucketOf(score: number | null): string {
  if (score == null) return "Not scored";
  const r = ICP_RANGES.find((x) => score >= x.min && score <= x.max);
  return r ? `${r.label} · ${r.rating}` : "Not scored";
}

export type FunnelRow = FunnelCounts & {
  label: string;
  /** ordered / found; null when nothing was found */
  orderRate: number | null;
};

function toRows(groups: Map<string, FunnelCounts>): FunnelRow[] {
  return Array.from(groups.entries()).map(([label, c]) => ({
    label,
    ...c,
    orderRate: c.found > 0 ? c.ordered / c.found : null,
  }));
}

function groupBy(prospects: FunnelProspect[], key: (p: FunnelProspect) => string): Map<string, FunnelCounts> {
  const m = new Map<string, FunnelCounts>();
  for (const p of prospects) {
    const k = key(p);
    let c = m.get(k);
    if (!c) m.set(k, (c = emptyCounts()));
    add(c, p);
  }
  return m;
}

export type FunnelReport = {
  totals: FunnelCounts;
  bySource: FunnelRow[];
  byState: FunnelRow[];
  byIcp: FunnelRow[];
};

/** Keep the busiest `limit` rows and fold the rest into "Other". */
function topWithOther(rows: FunnelRow[], limit: number): FunnelRow[] {
  const sorted = [...rows].sort((a, b) => b.found - a.found || a.label.localeCompare(b.label));
  if (sorted.length <= limit) return sorted;
  const other = emptyCounts();
  for (const r of sorted.slice(limit)) {
    for (const step of FUNNEL_STEPS) other[step] += r[step];
    other.revenue += r.revenue;
  }
  return [
    ...sorted.slice(0, limit),
    { label: "Other", ...other, orderRate: other.found > 0 ? other.ordered / other.found : null },
  ];
}

export function buildFunnel(prospects: FunnelProspect[], stateLimit = 8): FunnelReport {
  const totals = emptyCounts();
  for (const p of prospects) add(totals, p);

  const bySource = toRows(groupBy(prospects, (p) => sourceOf(p.tags))).sort(
    (a, b) => b.found - a.found || a.label.localeCompare(b.label),
  );
  const byState = topWithOther(
    toRows(groupBy(prospects, (p) => p.state?.trim().toUpperCase() || "No state")),
    stateLimit,
  );
  // Fixed order: best tier first, "Not scored" last; tiers with nobody in them are left out
  const icpGroups = groupBy(prospects, (p) => icpBucketOf(p.icpScore));
  const icpOrder = [...ICP_RANGES.map((r) => `${r.label} · ${r.rating}`), "Not scored"];
  const byIcp = toRows(icpGroups).sort((a, b) => icpOrder.indexOf(a.label) - icpOrder.indexOf(b.label));

  return { totals, bySource, byState, byIcp };
}
