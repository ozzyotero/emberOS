"use server";

import { revalidatePath } from "next/cache";
import { Prisma, type Prospect } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth";
import { audit } from "@/server/audit";
import { ICP_AI_KEY, cleanIcpAnswers, computeIcpScore, icpAiMeta, type IcpAiMeta } from "@/lib/icp";
import { readIgStats, withIgStats, type ProspectIgStats } from "@/lib/prospect-instagram";
import { prescoreIcpAI } from "@/server/ai/icp-prescore";
import { discoverInstagramAccount, instagramConfigured } from "@/server/integrations/meta";
import { cleanInstagramHandle, summarizeProfile } from "@/server/social/instagram";

/** Prospects nobody — rep or AI — has looked at yet. */
const NEVER_SCORED = {
  archivedAt: null,
  icpScoredAt: null,
  icpAnswers: { equals: Prisma.DbNull },
} satisfies Prisma.ProspectWhereInput;

function revalidate(id?: string) {
  revalidatePath("/prospects");
  revalidatePath("/prospects/funnel");
  if (id) revalidatePath(`/prospects/${id}`);
}

async function fetchIgStats(
  instagram: string | null,
): Promise<{ ok: true; stats: ProspectIgStats } | { ok: false; error: string }> {
  if (!instagramConfigured()) return { ok: false, error: "Instagram isn't connected yet." };
  const handle = cleanInstagramHandle(instagram);
  if (!handle) return { ok: false, error: "This prospect has no Instagram handle yet — add one or run Enrich." };
  const r = await discoverInstagramAccount(handle);
  if (!r.ok) {
    const code = r.error.code;
    if (code === "meta.110" || code === "meta.not_found") {
      return { ok: false, error: `@${handle} isn't a Business or Creator account (or doesn't exist), so Meta won't share its numbers.` };
    }
    if (code === "meta.190") return { ok: false, error: "The Meta access token has expired — generate a new one." };
    if (code === "meta.4" || code === "meta.17" || code === "meta.32") {
      return { ok: false, error: "Meta rate limit reached — try again in a few minutes." };
    }
    return { ok: false, error: r.error.message };
  }
  const p = summarizeProfile(r.value);
  const lastPostAt = p.recentPosts.map((x) => x.postedAt).filter((x): x is string => Boolean(x)).sort().pop() ?? null;
  return {
    ok: true,
    stats: {
      handle: p.handle,
      followers: p.followerCount,
      posts: p.postCount,
      engagementRate: p.engagementRate,
      avgLikes: p.avgLikes,
      lastPostAt,
      fetchedAt: new Date().toISOString(),
    },
  };
}

/** Pull follower count, posting activity and engagement for a prospect's Instagram. */
export async function refreshProspectInstagram(
  id: string,
): Promise<{ ok: true; id: string; followers: number | null } | { ok: false; error: string }> {
  await requireUser();
  const p = await prisma.prospect.findUnique({ where: { id }, select: { id: true, instagram: true, aiEnrichment: true } });
  if (!p) return { ok: false, error: "Prospect not found." };
  const r = await fetchIgStats(p.instagram);
  if (!r.ok) return r;
  await prisma.prospect.update({
    where: { id },
    data: { aiEnrichment: withIgStats(p.aiEnrichment, r.stats) as Prisma.InputJsonObject },
  });
  revalidate(id);
  return { ok: true, id, followers: r.stats.followers };
}

type PrescoreOutcome =
  | { ok: true; recognized: boolean; score: number | null; answered: number }
  | { ok: false; error: string };

async function prescore(p: Prospect): Promise<PrescoreOutcome> {
  // Instagram numbers ground the "social presence" answer; a failed lookup just means no numbers.
  let ig = readIgStats(p.aiEnrichment);
  let enrichment: unknown = p.aiEnrichment;
  if (!ig && p.instagram && instagramConfigured()) {
    const fetched = await fetchIgStats(p.instagram);
    if (fetched.ok) {
      ig = fetched.stats;
      enrichment = withIgStats(p.aiEnrichment, fetched.stats);
    }
  }

  const r = await prescoreIcpAI(p, ig);
  if (!r.ok) return r;
  const e = r.data;

  const { score, answered } = computeIcpScore(e.answers);
  const meta: IcpAiMeta = {
    at: new Date().toISOString(),
    recognized: e.recognized,
    keys: Object.keys(e.answers),
    evidence: e.evidence,
    summary: e.summary,
  };
  await prisma.prospect.update({
    where: { id: p.id },
    data: {
      icpAnswers: { ...e.answers, [ICP_AI_KEY]: meta } as Prisma.InputJsonObject,
      icpScore: answered > 0 ? score : null,
      icpScoredAt: answered > 0 ? new Date() : null,
      // Fill blanks only — never overwrite what the team entered.
      city: p.city ?? e.city ?? undefined,
      state: p.state ?? e.state ?? undefined,
      instagram: p.instagram ?? e.instagram ?? undefined,
      ...(enrichment !== p.aiEnrichment ? { aiEnrichment: enrichment as Prisma.InputJsonObject } : {}),
    },
  });
  return { ok: true, recognized: e.recognized, score: answered > 0 ? score : null, answered };
}

/** A rep's own assessment is never replaced by an estimate. */
function hasRepAssessment(p: Pick<Prospect, "icpAnswers">): boolean {
  return Object.keys(cleanIcpAnswers(p.icpAnswers)).length > 0 && icpAiMeta(p.icpAnswers) == null;
}

/** AI-estimate one prospect's ICP checklist from public information. */
export async function prescoreProspectIcp(
  id: string,
): Promise<
  | { ok: true; id: string; recognized: boolean; score: number | null; answered: number }
  | { ok: false; error: string }
> {
  const user = await requireUser();
  const p = await prisma.prospect.findUnique({ where: { id } });
  if (!p) return { ok: false, error: "Prospect not found." };
  if (hasRepAssessment(p)) {
    return { ok: false, error: "This prospect already has an assessment from your team — the AI won't overwrite it." };
  }
  const r = await prescore(p);
  if (!r.ok) return r;
  await audit("prospects.icp_prescored", {
    actorId: user.id,
    entityType: "Prospect",
    entityId: id,
    diff: { icpScore: r.score, answered: r.answered, recognized: r.recognized },
  });
  revalidate(id);
  return { ok: true, id, recognized: r.recognized, score: r.score, answered: r.answered };
}

/**
 * Batch pre-score: up to `limit` never-scored prospects per call, run in
 * parallel (each is a ~10s web lookup). The UI calls this repeatedly until
 * remaining = 0. Prospects the AI can't find online are marked so they are
 * not retried forever.
 */
export async function batchPrescoreIcp(
  limit = 4,
): Promise<
  | { ok: true; scored: number; notFound: number; failed: number; remaining: number; firstError: string | null }
  | { ok: false; error: string }
> {
  const user = await requireUser();
  const todo = await prisma.prospect.findMany({
    where: NEVER_SCORED,
    orderBy: { createdAt: "asc" },
    take: Math.min(Math.max(limit, 1), 6),
  });
  const results = await Promise.all(todo.map((p) => prescore(p)));
  const scored = results.filter((r) => r.ok && r.score != null).length;
  const notFound = results.filter((r) => r.ok && r.score == null).length;
  const failures = results.filter((r): r is { ok: false; error: string } => !r.ok);
  const remaining = await prisma.prospect.count({ where: NEVER_SCORED });
  if (scored + notFound > 0) {
    await audit("prospects.icp_prescored_batch", { actorId: user.id, diff: { scored, notFound, failed: failures.length } });
    revalidate();
  }
  return { ok: true, scored, notFound, failed: failures.length, remaining, firstError: failures[0]?.error ?? null };
}
