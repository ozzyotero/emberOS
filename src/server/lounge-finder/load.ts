import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { agentSearchesUsedThisMonth } from "./search";

export const FIND_VIEWS = ["new", "unconfirmed", "review", "existing", "added", "dismissed", "all"] as const;
export type FindView = (typeof FIND_VIEWS)[number];
export const FIND_TYPES = ["lounge", "cigar_shop"] as const;

const VIEW_WHERE: Record<FindView, Prisma.TerritoryCandidateWhereInput> = {
  // Unconfirmed tobacco shops are mostly smoke shops — kept out of the main list.
  new: { decision: "PENDING", match: "NEW", relevance: { not: "tobacco_shop" } },
  unconfirmed: { decision: "PENDING", match: "NEW", relevance: "tobacco_shop" },
  review: { decision: "PENDING", match: "REVIEW" },
  existing: { match: { in: ["PROSPECT", "CUSTOMER"] } },
  added: { decision: "ADDED" },
  dismissed: { decision: "DISMISSED" },
  all: {},
};

export const PAGE_SIZE = 25;

export async function loadTerritories() {
  const [territories, listings, release, used] = await Promise.all([
    prisma.territory.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { candidates: true } } },
    }),
    prisma.placeListing.count(),
    prisma.placeListing.findFirst({ select: { release: true, importedAt: true } }),
    agentSearchesUsedThisMonth(),
  ]);
  const ids = territories.map((t) => t.id);
  const [fresh, added, openJobs] = await Promise.all([
    prisma.territoryCandidate.groupBy({ by: ["territoryId"], where: { territoryId: { in: ids }, ...VIEW_WHERE.new }, _count: true }),
    prisma.territoryCandidate.groupBy({ by: ["territoryId"], where: { territoryId: { in: ids }, decision: "ADDED" }, _count: true }),
    prisma.territoryJob.groupBy({ by: ["territoryId"], where: { territoryId: { in: ids }, status: { in: ["QUEUED", "RUNNING"] } }, _count: true }),
  ]);
  const by = (rows: { territoryId: string; _count: number }[]) => new Map(rows.map((r) => [r.territoryId, r._count]));
  const [f, a, o] = [by(fresh), by(added), by(openJobs)];
  return {
    territories: territories.map((t) => ({
      id: t.id,
      name: t.name,
      states: t.states,
      status: t.status,
      found: t._count.candidates,
      fresh: f.get(t.id) ?? 0,
      added: a.get(t.id) ?? 0,
      openJobs: o.get(t.id) ?? 0,
      lastSearchedAt: t.lastSearchedAt?.toISOString() ?? null,
    })),
    baseList: { listings, release: release?.release ?? null, importedAt: release?.importedAt.toISOString() ?? null },
    agent: { used, cap: env.LOUNGE_FINDER_MONTHLY_AGENT_CAP, perTerritory: env.LOUNGE_FINDER_CITIES_PER_TERRITORY },
  };
}

export async function loadTerritory(id: string, opts: { view: FindView; type?: string; q?: string; page: number }) {
  const territory = await prisma.territory.findUnique({ where: { id } });
  if (!territory) return null;

  const base: Prisma.TerritoryCandidateWhereInput = { territoryId: id };
  const where: Prisma.TerritoryCandidateWhereInput = {
    ...base,
    ...VIEW_WHERE[opts.view],
    ...(opts.type && (FIND_TYPES as readonly string[]).includes(opts.type) ? { relevance: opts.type } : {}),
    ...(opts.q
      ? { OR: [{ name: { contains: opts.q, mode: "insensitive" } }, { city: { contains: opts.q, mode: "insensitive" } }] }
      : {}),
  };

  const [total, viewCounts, lounges, jobs, points] = await Promise.all([
    prisma.territoryCandidate.count({ where }),
    Promise.all(FIND_VIEWS.map((v) => prisma.territoryCandidate.count({ where: { ...base, ...VIEW_WHERE[v] } }))),
    prisma.territoryCandidate.count({ where: { ...base, relevance: "lounge" } }),
    prisma.territoryJob.findMany({ where: { territoryId: id }, orderBy: { createdAt: "asc" } }),
    prisma.territoryCandidate.findMany({
      where: { ...base, lat: { not: null }, lng: { not: null }, decision: { not: "DISMISSED" } },
      select: { id: true, name: true, city: true, relevance: true, match: true, decision: true, lat: true, lng: true },
      take: 2000,
    }),
  ]);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, opts.page), pageCount);
  const rows = await prisma.territoryCandidate.findMany({
    where,
    orderBy: [{ city: "asc" }, { name: "asc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  // Names of the records uncertain matches point at, for the review queue.
  const pIds = rows.map((r) => r.matchedProspectId).filter((x): x is string => Boolean(x));
  const cIds = rows.map((r) => r.matchedCustomerId).filter((x): x is string => Boolean(x));
  const [mp, mc] = await Promise.all([
    pIds.length ? prisma.prospect.findMany({ where: { id: { in: pIds } }, select: { id: true, businessName: true, city: true } }) : [],
    cIds.length ? prisma.customer.findMany({ where: { id: { in: cIds } }, select: { id: true, businessName: true, city: true } }) : [],
  ]);
  const pName = new Map(mp.map((x) => [x.id, x]));
  const cName = new Map(mc.map((x) => [x.id, x]));

  const counts = Object.fromEntries(FIND_VIEWS.map((v, i) => [v, viewCounts[i]!])) as Record<FindView, number>;
  return {
    territory: {
      id: territory.id,
      name: territory.name,
      query: territory.query,
      covers: territory.covers,
      states: territory.states,
      status: territory.status,
      bbox: { minLat: territory.minLat, maxLat: territory.maxLat, minLng: territory.minLng, maxLng: territory.maxLng },
      createdById: territory.createdById,
    },
    counts,
    lounges,
    jobs: jobs.map((j) => ({ id: j.id, city: j.city, state: j.state, status: j.status, found: j.found, error: j.error })),
    points: points.map((p) => ({ ...p, lat: p.lat!, lng: p.lng! })),
    rows: rows.map((r) => {
      const known = r.matchedCustomerId ? cName.get(r.matchedCustomerId) : r.matchedProspectId ? pName.get(r.matchedProspectId) : undefined;
      return {
        id: r.id,
        name: r.name,
        relevance: r.relevance,
        source: r.source,
        street: r.street,
        city: r.city,
        state: r.state,
        phone: r.phone,
        email: r.email,
        website: r.website,
        instagram: r.instagram,
        sourceUrl: r.sourceUrl,
        note: r.note,
        match: r.match,
        matchReason: r.matchReason,
        decision: r.decision,
        prospectId: r.prospectId,
        known: known
          ? {
              kind: r.matchedCustomerId ? ("customer" as const) : ("prospect" as const),
              id: known.id,
              name: known.businessName,
              city: known.city,
            }
          : null,
      };
    }),
    total,
    page,
    pageCount,
  };
}

export type TerritoryDetail = NonNullable<Awaited<ReturnType<typeof loadTerritory>>>;
export type FindRow = TerritoryDetail["rows"][number];
export type MapPoint = TerritoryDetail["points"][number];
