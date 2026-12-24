import "server-only";
import { prisma } from "@/lib/prisma";
import { findMatch, type Matchable } from "@/lib/lounge-finder/dedupe";

/** Everything already in EmberOS that a found place could be a duplicate of. */
export type Known = { prospects: Matchable[]; customers: Matchable[] };

export async function loadKnown(): Promise<Known> {
  const [prospects, customers] = await Promise.all([
    prisma.prospect.findMany({
      where: { archivedAt: null },
      select: { id: true, businessName: true, phone: true, website: true, city: true, state: true, latitude: true, longitude: true },
    }),
    prisma.customer.findMany({
      where: { archivedAt: null },
      select: { id: true, businessName: true, phone: true, city: true, state: true },
    }),
  ]);
  return {
    prospects: prospects.map((p) => ({
      id: p.id, name: p.businessName, phone: p.phone, website: p.website, city: p.city, state: p.state, lat: p.latitude, lng: p.longitude,
    })),
    customers: customers.map((c) => ({ id: c.id, name: c.businessName, phone: c.phone, city: c.city, state: c.state })),
  };
}

export type KnownMatch = {
  match: "NEW" | "PROSPECT" | "CUSTOMER" | "REVIEW";
  matchReason: string | null;
  matchedProspectId: string | null;
  matchedCustomerId: string | null;
};

/**
 * Customers are checked first: a current customer must never be pitched as
 * a prospect. A certain match is recorded; an uncertain one goes to review.
 */
export function matchKnown(found: Matchable, known: Known): KnownMatch {
  const c = findMatch(found, known.customers);
  if (c.kind === "duplicate") {
    return { match: "CUSTOMER", matchReason: c.reason, matchedProspectId: null, matchedCustomerId: c.id };
  }
  const p = findMatch(found, known.prospects);
  if (p.kind === "duplicate") {
    return { match: "PROSPECT", matchReason: p.reason, matchedProspectId: p.id, matchedCustomerId: null };
  }
  if (c.kind === "review") {
    return { match: "REVIEW", matchReason: `Possible existing customer — ${c.reason.toLowerCase()}`, matchedProspectId: null, matchedCustomerId: c.id };
  }
  if (p.kind === "review") {
    return { match: "REVIEW", matchReason: `Possible existing prospect — ${p.reason.toLowerCase()}`, matchedProspectId: p.id, matchedCustomerId: null };
  }
  return { match: "NEW", matchReason: null, matchedProspectId: null, matchedCustomerId: null };
}
