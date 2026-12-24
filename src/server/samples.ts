import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { n } from "@/server/sales";
import { utcDayOf } from "@/server/tasks/logic";
import { summarizeSamples, type SampleMethod, type SampleOutcome, type SampleSummary } from "@/lib/samples";

export type SampleRow = {
  id: string;
  prospectId: string;
  businessName: string;
  city: string | null;
  state: string | null;
  sentAt: string; // ISO, UTC midnight
  method: SampleMethod;
  cigarCount: number;
  contents: string | null;
  costUsd: number | null;
  followUpAt: string | null;
  outcome: SampleOutcome;
  outcomeAt: string | null;
  outcomeNotes: string | null;
  loggedBy: string | null;
};

const SELECT = {
  id: true,
  prospectId: true,
  sentAt: true,
  method: true,
  cigarCount: true,
  contents: true,
  costUsd: true,
  followUpAt: true,
  outcome: true,
  outcomeAt: true,
  outcomeNotes: true,
  prospect: { select: { businessName: true, city: true, state: true } },
  createdBy: { select: { fullName: true, email: true } },
} satisfies Prisma.ProspectSampleSelect;

type Payload = Prisma.ProspectSampleGetPayload<{ select: typeof SELECT }>;

function toRow(s: Payload): SampleRow {
  return {
    id: s.id,
    prospectId: s.prospectId,
    businessName: s.prospect.businessName,
    city: s.prospect.city,
    state: s.prospect.state,
    sentAt: s.sentAt.toISOString(),
    method: s.method,
    cigarCount: s.cigarCount,
    contents: s.contents,
    costUsd: s.costUsd != null ? n(s.costUsd) : null,
    followUpAt: s.followUpAt?.toISOString() ?? null,
    outcome: s.outcome,
    outcomeAt: s.outcomeAt?.toISOString() ?? null,
    outcomeNotes: s.outcomeNotes,
    loggedBy: s.createdBy?.fullName ?? s.createdBy?.email ?? null,
  };
}

export const SAMPLE_VIEWS = ["all", "awaiting", "overdue", "ordered", "declined", "no_reply"] as const;
export type SampleView = (typeof SAMPLE_VIEWS)[number];

export const SAMPLES_PER_PAGE = 25;

function whereFor(view: SampleView, now: Date): Prisma.ProspectSampleWhereInput {
  switch (view) {
    case "awaiting":
      return { outcome: "PENDING" };
    case "overdue":
      return { outcome: "PENDING", followUpAt: { lt: utcDayOf(now) } };
    case "ordered":
      return { outcome: "ORDERED" };
    case "declined":
      return { outcome: "DECLINED" };
    case "no_reply":
      return { outcome: "NO_REPLY" };
    default:
      return {};
  }
}

export async function loadSampleList(params: { view: SampleView; page: number }): Promise<{
  rows: SampleRow[];
  total: number;
  pageCount: number;
  page: number;
  summary: SampleSummary;
}> {
  const now = new Date();
  const where = whereFor(params.view, now);
  const [total, all] = await Promise.all([
    prisma.prospectSample.count({ where }),
    // Summary covers every sample, whatever view is showing
    prisma.prospectSample.findMany({
      select: { outcome: true, followUpAt: true, cigarCount: true, costUsd: true },
    }),
  ]);
  const pageCount = Math.max(1, Math.ceil(total / SAMPLES_PER_PAGE));
  const page = Math.min(Math.max(1, params.page), pageCount);
  const rows = await prisma.prospectSample.findMany({
    where,
    select: SELECT,
    // Awaiting views: soonest follow-up first; otherwise newest drop first
    orderBy:
      params.view === "awaiting" || params.view === "overdue"
        ? [{ followUpAt: { sort: "asc", nulls: "last" } }, { sentAt: "desc" }]
        : [{ sentAt: "desc" }, { createdAt: "desc" }],
    skip: (page - 1) * SAMPLES_PER_PAGE,
    take: SAMPLES_PER_PAGE,
  });
  return {
    rows: rows.map(toRow),
    total,
    pageCount,
    page,
    summary: summarizeSamples(
      all.map((s) => ({ ...s, costUsd: s.costUsd != null ? n(s.costUsd) : null })),
      now,
    ),
  };
}

export async function loadProspectSamples(prospectId: string): Promise<SampleRow[]> {
  const rows = await prisma.prospectSample.findMany({
    where: { prospectId },
    select: SELECT,
    orderBy: [{ sentAt: "desc" }, { createdAt: "desc" }],
  });
  return rows.map(toRow);
}
