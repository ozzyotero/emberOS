import { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { runQueuedJobs } from "@/server/lounge-finder/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Every minute: work through queued Lounge Finder city searches (AI web
 * research, about a minute each, three at a time). Does nothing — and costs
 * nothing — when the queue is empty.
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (env.CRON_SECRET && auth !== `Bearer ${env.CRON_SECRET}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const waiting = await prisma.territoryJob.count({ where: { status: { in: ["QUEUED", "RUNNING"] } } });
  const searching = waiting === 0 ? await prisma.territory.count({ where: { status: "SEARCHING" } }) : 1;
  if (waiting === 0 && searching === 0) return Response.json({ ok: true, idle: true });
  return Response.json({ ok: true, ...(await runQueuedJobs(3)) });
}
