import "server-only";
import { prisma } from "@/lib/prisma";
import { n } from "@/server/sales";
import { buildFunnel, type FunnelProspect, type FunnelReport } from "@/lib/funnel";

export const FUNNEL_RANGES = [
  { key: "90", label: "Last 90 days", days: 90 },
  { key: "180", label: "Last 6 months", days: 180 },
  { key: "365", label: "Last 12 months", days: 365 },
  { key: "all", label: "All time", days: null },
] as const;
export type FunnelRangeKey = (typeof FUNNEL_RANGES)[number]["key"];

/**
 * The scouting funnel for prospects ADDED in the range (a cohort view):
 * how many of the accounts found then have since been contacted, sampled,
 * ordered and reordered. Archived prospects are left out.
 */
export async function loadFunnelReport(range: FunnelRangeKey): Promise<FunnelReport & { since: Date | null }> {
  const days = FUNNEL_RANGES.find((r) => r.key === range)?.days ?? null;
  const since = days ? new Date(Date.now() - days * 86400000) : null;

  const prospects = await prisma.prospect.findMany({
    where: { archivedAt: null, ...(since ? { createdAt: { gte: since } } : {}) },
    select: {
      id: true,
      stage: true,
      tags: true,
      state: true,
      icpScore: true,
      customerId: true,
    },
  });
  if (prospects.length === 0) return { ...buildFunnel([]), since };

  const ids = prospects.map((p) => p.id);
  const customerIds = prospects.map((p) => p.customerId).filter((x): x is string => Boolean(x));

  const [contactActs, sampleActs, sampleRows, sales] = await Promise.all([
    prisma.prospectActivity.groupBy({
      by: ["prospectId"],
      where: { prospectId: { in: ids }, kind: { in: ["CALL", "MEETING", "EMAIL", "SMS", "VISIT"] } },
      _count: { _all: true },
    }),
    prisma.prospectActivity.groupBy({
      by: ["prospectId"],
      where: { prospectId: { in: ids }, kind: "SAMPLE" },
      _count: { _all: true },
    }),
    prisma.prospectSample.groupBy({
      by: ["prospectId"],
      where: { prospectId: { in: ids } },
      _count: { _all: true },
    }),
    customerIds.length === 0
      ? Promise.resolve([])
      : prisma.sale.groupBy({
          by: ["customerId"],
          where: { customerId: { in: customerIds }, status: { notIn: ["DRAFT", "CANCELLED"] } },
          _count: { _all: true },
          _sum: { grandTotal: true },
        }),
  ]);

  const contacted = new Set(contactActs.map((a) => a.prospectId));
  const samples = new Map<string, number>();
  // A sample logged the old way (activity only) still counts as one drop
  for (const a of sampleActs) samples.set(a.prospectId, 1);
  for (const s of sampleRows) samples.set(s.prospectId, Math.max(samples.get(s.prospectId) ?? 0, s._count._all));
  const salesBy = new Map(sales.map((s) => [s.customerId, { count: s._count._all, revenue: s._sum.grandTotal != null ? n(s._sum.grandTotal) : 0 }]));

  const rows: FunnelProspect[] = prospects.map((p) => {
    const sale = p.customerId ? salesBy.get(p.customerId) : undefined;
    return {
      stage: p.stage,
      tags: p.tags,
      state: p.state,
      icpScore: p.icpScore,
      // lastContactDate alone is not proof: stage changes set it too
      contacted: contacted.has(p.id),
      sampleCount: samples.get(p.id) ?? 0,
      saleCount: sale?.count ?? 0,
      revenue: sale?.revenue ?? 0,
    };
  });
  return { ...buildFunnel(rows), since };
}
