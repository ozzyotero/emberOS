"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isAdmin } from "@/server/auth";
import { audit } from "@/server/audit";
import { validateBbox, type ResolvedRegion } from "@/lib/lounge-finder/region";
import { resolveRegion } from "@/server/lounge-finder/resolve-region";
import { previewRegion, startTerritory, type RegionPreview } from "@/server/lounge-finder/search";

type Fail = { ok: false; error: string };

const RegionSchema = z.object({
  label: z.string().min(1).max(120),
  covers: z.string().max(600),
  states: z.array(z.string().regex(/^[A-Z]{2}$/)).min(1).max(12),
  bbox: z.object({ minLat: z.number(), maxLat: z.number(), minLng: z.number(), maxLng: z.number() }),
  cities: z.array(z.object({ name: z.string().min(1).max(100), state: z.string().regex(/^[A-Z]{2}$/) })).max(40),
});

/** Step 1: work out the area from what was typed and show what a search would cover. Writes nothing. */
export async function lookUpRegion(
  query: string,
): Promise<{ ok: true; region: ResolvedRegion; preview: RegionPreview; baseListEmpty: boolean } | Fail> {
  await requireUser();
  const r = await resolveRegion(query);
  if (!r.ok) return r;
  const [preview, listings] = await Promise.all([previewRegion(r.region), prisma.placeListing.count()]);
  return { ok: true, region: r.region, preview, baseListEmpty: listings === 0 };
}

/** Step 2: the user confirmed the area — create the territory and start searching. */
export async function findLounges(query: string, rawRegion: unknown): Promise<{ ok: true; id: string } | Fail> {
  const user = await requireUser();
  const parsed = RegionSchema.safeParse(rawRegion);
  if (!parsed.success) return { ok: false, error: "That area is no longer valid — look it up again." };
  const problem = validateBbox(parsed.data.bbox);
  if (problem) return { ok: false, error: problem };
  const id = await startTerritory(parsed.data, query.trim().slice(0, 200), user.id);
  await audit("lounge_finder.territory_created", { actorId: user.id, entityType: "Territory", entityId: id, diff: { name: parsed.data.label } });
  revalidatePath("/territories");
  return { ok: true, id };
}

const BUSINESS_TYPE: Record<string, string> = { lounge: "Retail + lounge", cigar_shop: "Retail", tobacco_shop: "Retail" };

/**
 * Turn finds into prospects. Only finds that are new (or were reviewed and
 * judged new) can be added — existing customers and prospects are skipped.
 */
export async function addFindsToProspects(
  territoryId: string,
  candidateIds: string[],
): Promise<{ ok: true; added: number; skipped: number } | Fail> {
  const user = await requireUser();
  const ids = [...new Set(candidateIds)].slice(0, 200);
  if (ids.length === 0) return { ok: false, error: "Select at least one place." };
  const territory = await prisma.territory.findUnique({ where: { id: territoryId }, select: { id: true, name: true } });
  if (!territory) return { ok: false, error: "Territory not found." };
  const finds = await prisma.territoryCandidate.findMany({
    where: { id: { in: ids }, territoryId, decision: "PENDING", match: "NEW" },
  });
  let added = 0;
  for (const f of finds) {
    const prospect = await prisma.$transaction(async (tx) => {
      // Re-check inside the transaction so a double tap can't create two prospects.
      const fresh = await tx.territoryCandidate.updateMany({
        where: { id: f.id, decision: "PENDING" },
        data: { decision: "ADDED" },
      });
      if (fresh.count !== 1) return null;
      const p = await tx.prospect.create({
        data: {
          businessName: f.name,
          businessType: BUSINESS_TYPE[f.relevance] ?? "Retail",
          street: f.street,
          city: f.city,
          state: f.state,
          zipCode: f.postcode,
          latitude: f.lat,
          longitude: f.lng,
          phone: f.phone,
          email: f.email,
          website: f.website,
          instagram: f.instagram,
          facebook: f.facebook,
          territory: territory.name,
          tags: ["lounge-finder"],
          notes:
            [f.note, f.sourceUrl ? `Found by Lounge Finder AI search: ${f.sourceUrl}` : "Found by Lounge Finder (Overture Maps listing)."]
              .filter(Boolean)
              .join("\n") || null,
        },
      });
      await tx.territoryCandidate.update({ where: { id: f.id }, data: { prospectId: p.id } });
      return p;
    });
    if (prospect) added++;
  }
  if (added > 0) {
    await audit("lounge_finder.finds_added", { actorId: user.id, entityType: "Territory", entityId: territoryId, diff: { added } });
    revalidatePath("/prospects");
  }
  revalidatePath(`/territories/${territoryId}`);
  return { ok: true, added, skipped: ids.length - added };
}

export async function dismissFinds(territoryId: string, candidateIds: string[]): Promise<{ ok: true; dismissed: number } | Fail> {
  await requireUser();
  const r = await prisma.territoryCandidate.updateMany({
    where: { id: { in: candidateIds.slice(0, 500) }, territoryId, decision: "PENDING" },
    data: { decision: "DISMISSED" },
  });
  revalidatePath(`/territories/${territoryId}`);
  return { ok: true, dismissed: r.count };
}

/** Review queue: a person decides whether an uncertain match is the same business. */
export async function resolveReview(candidateId: string, same: boolean): Promise<{ ok: true } | Fail> {
  await requireUser();
  const c = await prisma.territoryCandidate.findUnique({
    where: { id: candidateId },
    select: { id: true, territoryId: true, match: true, matchedCustomerId: true, matchedProspectId: true },
  });
  if (!c || c.match !== "REVIEW") return { ok: false, error: "This match was already reviewed." };
  await prisma.territoryCandidate.update({
    where: { id: candidateId },
    data: same
      ? { match: c.matchedCustomerId ? "CUSTOMER" : "PROSPECT", matchReason: "Confirmed as the same business" }
      : { match: "NEW", matchReason: null, matchedCustomerId: null, matchedProspectId: null },
  });
  revalidatePath(`/territories/${c.territoryId}`);
  return { ok: true };
}

export async function deleteTerritory(id: string): Promise<{ ok: true } | Fail> {
  const user = await requireUser();
  const t = await prisma.territory.findUnique({ where: { id }, select: { createdById: true } });
  if (!t) return { ok: false, error: "Territory not found." };
  if (t.createdById !== user.id && !isAdmin(user)) return { ok: false, error: "Only the person who created it or an admin can delete a territory." };
  await prisma.territory.delete({ where: { id } });
  await audit("lounge_finder.territory_deleted", { actorId: user.id, entityType: "Territory", entityId: id });
  revalidatePath("/territories");
  return { ok: true };
}
