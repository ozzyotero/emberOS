/**
 * Sample tracking — shared labels and pure helpers (client + server).
 * Dates are day-granular and stored as UTC midnight, like tasks.
 */

export const SAMPLE_OUTCOMES = ["PENDING", "ORDERED", "DECLINED", "NO_REPLY"] as const;
export type SampleOutcome = (typeof SAMPLE_OUTCOMES)[number];

export const SAMPLE_METHODS = ["IN_PERSON", "SHIPPED"] as const;
export type SampleMethod = (typeof SAMPLE_METHODS)[number];

export const OUTCOME_LABEL: Record<SampleOutcome, string> = {
  PENDING: "Awaiting outcome",
  ORDERED: "Ordered",
  DECLINED: "Declined",
  NO_REPLY: "No reply",
};

export const METHOD_LABEL: Record<SampleMethod, string> = {
  IN_PERSON: "Dropped off",
  SHIPPED: "Shipped",
};

/** Days after the drop that the follow-up defaults to. */
export const DEFAULT_FOLLOW_UP_DAYS = 7;

/** "2026-12-24" + 7 → "2026-12-31". Returns "" for an invalid date. */
export function addDaysYmd(ymd: string, days: number): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

export type SampleLike = {
  outcome: SampleOutcome;
  followUpAt: Date | null;
  cigarCount: number;
  costUsd: number | null;
};

function utcDay(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** A pending sample whose follow-up day has passed. */
export function isFollowUpOverdue(s: Pick<SampleLike, "outcome" | "followUpAt">, now: Date): boolean {
  return s.outcome === "PENDING" && s.followUpAt != null && utcDay(s.followUpAt) < utcDay(now);
}

export type SampleSummary = {
  total: number;
  cigars: number;
  awaiting: number;
  overdue: number;
  ordered: number;
  declined: number;
  noReply: number;
  /** ordered / samples with a recorded outcome; null until one is decided */
  orderRate: number | null;
  costUsd: number;
  /** sample cost per order won; null with no orders or no cost recorded */
  costPerOrder: number | null;
};

export function summarizeSamples(samples: SampleLike[], now: Date): SampleSummary {
  let cigars = 0;
  let awaiting = 0;
  let overdue = 0;
  let ordered = 0;
  let declined = 0;
  let noReply = 0;
  let costUsd = 0;
  for (const s of samples) {
    cigars += s.cigarCount;
    costUsd += s.costUsd ?? 0;
    if (s.outcome === "PENDING") {
      awaiting++;
      if (isFollowUpOverdue(s, now)) overdue++;
    } else if (s.outcome === "ORDERED") ordered++;
    else if (s.outcome === "DECLINED") declined++;
    else noReply++;
  }
  const decided = ordered + declined + noReply;
  return {
    total: samples.length,
    cigars,
    awaiting,
    overdue,
    ordered,
    declined,
    noReply,
    orderRate: decided > 0 ? ordered / decided : null,
    costUsd,
    costPerOrder: ordered > 0 && costUsd > 0 ? costUsd / ordered : null,
  };
}
