import "server-only";
import { prisma } from "@/lib/prisma";
import { classifyPlace } from "@/lib/lounge-finder/relevance";
import { dedupeKey, findMatch, type Matchable } from "@/lib/lounge-finder/dedupe";
import { webResearchError } from "@/server/ai/web-research";
import { findLoungesAI } from "./agent";
import { loadKnown, matchKnown, type Known } from "./known";

/**
 * Queue worker for the AI city searches. Runs from a cron every minute, so
 * a search keeps going after the tab is closed.
 */

const MAX_ATTEMPTS = 2;
const STALE_MS = 8 * 60_000;

type Job = { id: string; territoryId: string; city: string; state: string; attempts: number };

async function runJob(job: Job, known: Known): Promise<number> {
  const existing = await prisma.territoryCandidate.findMany({
    where: { territoryId: job.territoryId },
    select: { id: true, name: true, phone: true, website: true, city: true, state: true, lat: true, lng: true, dedupeKey: true },
  });
  const inCity = existing.filter((e) => e.city?.trim().toLowerCase() === job.city.trim().toLowerCase());
  const places = await findLoungesAI(job.city, job.state, (inCity.length ? inCity : existing).map((e) => e.name));

  const have: Matchable[] = existing.map((e) => ({ ...e }));
  const keys = new Set(existing.map((e) => e.dedupeKey));
  let added = 0;
  for (const p of places) {
    // The agent is told to skip vape/hookah/smoke shops; this enforces it.
    if (classifyPlace(p.name, p.kind === "lounge" ? "cigar_bar" : "tobacco_shop") === null) continue;
    const m: Matchable = { id: `agent:${p.name}`, name: p.name, phone: p.phone, website: p.website, city: p.city, state: p.state };
    const key = dedupeKey(m);
    if (keys.has(key)) continue;
    const inList = findMatch(m, have);
    if (inList.kind === "duplicate") continue;
    keys.add(key);
    have.push(m);
    const note =
      inList.kind === "review"
        ? [p.note, `May be the same place as "${have.find((h) => h.id === inList.id)?.name ?? "another find"}" in this list.`].filter(Boolean).join(" ")
        : p.note;
    await prisma.territoryCandidate.createMany({
      data: [{
        territoryId: job.territoryId,
        source: "agent",
        dedupeKey: key,
        name: p.name,
        relevance: p.kind,
        street: p.street,
        city: p.city ?? job.city,
        state: p.state ?? job.state,
        postcode: p.postcode,
        phone: p.phone,
        website: p.website,
        instagram: p.instagram,
        sourceUrl: p.sourceUrl,
        note,
        ...matchKnown(m, known),
      }],
      skipDuplicates: true,
    });
    added++;
  }
  return added;
}

export type WorkerSummary = { ran: number; done: number; failed: number; requeued: number; found: number };

export async function runQueuedJobs(max = 3): Promise<WorkerSummary> {
  // A job stuck RUNNING means its function died — give it another go, or give up.
  const staleBefore = new Date(Date.now() - STALE_MS);
  await prisma.territoryJob.updateMany({
    where: { status: "RUNNING", startedAt: { lt: staleBefore }, attempts: { lt: MAX_ATTEMPTS } },
    data: { status: "QUEUED" },
  });
  await prisma.territoryJob.updateMany({
    where: { status: "RUNNING", startedAt: { lt: staleBefore } },
    data: { status: "FAILED", error: "Timed out.", finishedAt: new Date() },
  });

  const queued = await prisma.territoryJob.findMany({
    where: { status: "QUEUED" },
    orderBy: { createdAt: "asc" },
    take: max,
    select: { id: true, territoryId: true, city: true, state: true, attempts: true },
  });
  // Claim each job atomically so two overlapping cron runs never do the same city.
  const claimed: Job[] = [];
  for (const j of queued) {
    const r = await prisma.territoryJob.updateMany({
      where: { id: j.id, status: "QUEUED" },
      data: { status: "RUNNING", startedAt: new Date(), attempts: { increment: 1 } },
    });
    if (r.count === 1) claimed.push({ ...j, attempts: j.attempts + 1 });
  }

  const summary: WorkerSummary = { ran: claimed.length, done: 0, failed: 0, requeued: 0, found: 0 };
  if (claimed.length > 0) {
    const known = await loadKnown();
    await Promise.all(
      claimed.map(async (job) => {
        try {
          const found = await runJob(job, known);
          await prisma.territoryJob.update({
            where: { id: job.id },
            data: { status: "DONE", found, error: null, finishedAt: new Date() },
          });
          summary.done++;
          summary.found += found;
        } catch (e) {
          const retry = job.attempts < MAX_ATTEMPTS;
          await prisma.territoryJob.update({
            where: { id: job.id },
            data: {
              status: retry ? "QUEUED" : "FAILED",
              error: webResearchError(e, "City search"),
              finishedAt: retry ? null : new Date(),
            },
          });
          if (retry) summary.requeued++;
          else summary.failed++;
        }
      }),
    );
  }

  // Any territory with nothing left in the queue is finished.
  const searching = await prisma.territory.findMany({ where: { status: "SEARCHING" }, select: { id: true } });
  for (const t of searching) {
    const open = await prisma.territoryJob.count({ where: { territoryId: t.id, status: { in: ["QUEUED", "RUNNING"] } } });
    if (open === 0) await prisma.territory.update({ where: { id: t.id }, data: { status: "READY", lastSearchedAt: new Date() } });
  }
  return summary;
}
