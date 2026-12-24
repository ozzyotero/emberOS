import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { classifyPlace, RELEVANCE_RANK, type Relevance } from "@/lib/lounge-finder/relevance";
import { dedupeKey, findMatch, type Matchable } from "@/lib/lounge-finder/dedupe";
import { agentBudget, type ResolvedRegion } from "@/lib/lounge-finder/region";
import { loadKnown, matchKnown } from "./known";

/** Base-list rows inside the region, classified, noise removed, best first. */
async function listingsIn(region: ResolvedRegion) {
  const { bbox } = region;
  const rows = await prisma.placeListing.findMany({
    where: {
      state: { in: region.states },
      lat: { gte: bbox.minLat, lte: bbox.maxLat },
      lng: { gte: bbox.minLng, lte: bbox.maxLng },
    },
  });
  return rows
    .map((r) => ({ row: r, relevance: classifyPlace(r.name, r.category) }))
    .filter((x): x is { row: (typeof rows)[number]; relevance: Relevance } => x.relevance !== null)
    .sort(
      (a, b) =>
        RELEVANCE_RANK[b.relevance] - RELEVANCE_RANK[a.relevance] || (b.row.confidence ?? 0) - (a.row.confidence ?? 0),
    );
}

export type RegionPreview = { total: number; lounges: number; cigarShops: number; unconfirmed: number; agentSearches: number };

export function startOfMonthUtc(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export async function agentSearchesUsedThisMonth(): Promise<number> {
  // Failed searches (AI unavailable, out of credits) cost nothing, so they don't count.
  return prisma.territoryJob.count({ where: { createdAt: { gte: startOfMonthUtc() }, status: { not: "FAILED" } } });
}

async function budgetFor(region: ResolvedRegion): Promise<number> {
  return agentBudget({
    wanted: region.cities.length,
    perTerritory: env.LOUNGE_FINDER_CITIES_PER_TERRITORY,
    monthlyCap: env.LOUNGE_FINDER_MONTHLY_AGENT_CAP,
    usedThisMonth: await agentSearchesUsedThisMonth(),
  });
}

/** What a search of this region would return from the base list — nothing is written. */
export async function previewRegion(region: ResolvedRegion): Promise<RegionPreview> {
  const [found, agentSearches] = await Promise.all([listingsIn(region), budgetFor(region)]);
  return {
    total: found.length,
    lounges: found.filter((f) => f.relevance === "lounge").length,
    cigarShops: found.filter((f) => f.relevance === "cigar_shop").length,
    unconfirmed: found.filter((f) => f.relevance === "tobacco_shop").length,
    agentSearches,
  };
}

/**
 * Create the territory, fill it from the base list (deduped against itself
 * and against existing prospects and customers), and queue the AI city
 * searches that fill the gaps.
 */
export async function startTerritory(region: ResolvedRegion, query: string, userId: string): Promise<string> {
  const [found, known, budget] = await Promise.all([listingsIn(region), loadKnown(), budgetFor(region)]);

  const kept: Matchable[] = [];
  const keys = new Set<string>();
  const data: Prisma.TerritoryCandidateCreateManyInput[] = [];
  const territory = await prisma.territory.create({
    data: {
      name: region.label,
      query,
      covers: region.covers,
      states: region.states,
      minLat: region.bbox.minLat,
      maxLat: region.bbox.maxLat,
      minLng: region.bbox.minLng,
      maxLng: region.bbox.maxLng,
      cities: region.cities,
      status: budget > 0 ? "SEARCHING" : "READY",
      lastSearchedAt: new Date(),
      createdById: userId,
    },
  });

  for (const { row, relevance } of found) {
    const m: Matchable = {
      id: row.id, name: row.name, phone: row.phone, website: row.website, city: row.city, state: row.state, lat: row.lat, lng: row.lng,
    };
    const key = dedupeKey(m);
    // The base list repeats some businesses — keep the first (best) copy only.
    if (keys.has(key) || findMatch(m, kept).kind === "duplicate") continue;
    keys.add(key);
    kept.push(m);
    data.push({
      territoryId: territory.id,
      source: "listing",
      listingId: row.id,
      dedupeKey: key,
      name: row.name,
      relevance,
      category: row.category,
      street: row.street,
      city: row.city,
      state: row.state,
      postcode: row.postcode,
      lat: row.lat,
      lng: row.lng,
      phone: row.phone,
      website: row.website,
      email: row.email,
      instagram: row.instagram,
      facebook: row.facebook,
      ...matchKnown(m, known),
    });
  }
  for (let i = 0; i < data.length; i += 500) {
    await prisma.territoryCandidate.createMany({ data: data.slice(i, i + 500), skipDuplicates: true });
  }
  if (budget > 0) {
    await prisma.territoryJob.createMany({
      data: region.cities.slice(0, budget).map((c) => ({ territoryId: territory.id, city: c.name, state: c.state })),
    });
  }
  return territory.id;
}
