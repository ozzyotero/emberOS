import "server-only";
import { prisma } from "@/lib/prisma";
import { audit } from "@/server/audit";
import { facebookPageConfigured, instagramConfigured } from "@/server/integrations/meta";
import { buildFacebook, buildInstagram } from "./meta";
import { buildGa4, buildGsc, ga4Configured, gscConfigured } from "./google";
import type { Built, SyncOutcome } from "./shared";

export const SYNC_LABEL = "Auto-sync";

export type SyncSummary = {
  ran: boolean;
  outcomes: SyncOutcome[];
  configured: { instagram: boolean; facebook: boolean; ga4: boolean; gsc: boolean };
};

export function analyticsSyncConfigured() {
  return { instagram: instagramConfigured(), facebook: facebookPageConfigured(), ga4: ga4Configured(), gsc: gscConfigured() };
}

/**
 * Pull every configured source through its API and store the results as
 * AnalyticsImport rows — exactly what a CSV upload produces, so the
 * dashboard, panels, and AI insights need no changes. Each source fails
 * independently; nothing here throws.
 */
export async function syncAnalytics(opts: { actorId?: string | null } = {}): Promise<SyncSummary> {
  const configured = analyticsSyncConfigured();
  if (!Object.values(configured).some(Boolean)) return { ran: false, outcomes: [], configured };

  const owner =
    opts.actorId ??
    (await prisma.user.findFirst({ where: { isActive: true, role: "ADMIN" }, orderBy: { createdAt: "asc" }, select: { id: true } }))?.id ??
    (await prisma.user.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" }, select: { id: true } }))?.id;
  if (!owner) return { ran: false, outcomes: [{ reportType: "*", ok: false, error: "No active user to own the imports." }], configured };

  const builders: Array<{ name: string; enabled: boolean; run: () => Promise<Built[]> }> = [
    { name: "instagram", enabled: configured.instagram, run: buildInstagram },
    { name: "facebook", enabled: configured.facebook, run: buildFacebook },
    { name: "ga4", enabled: configured.ga4, run: buildGa4 },
    { name: "gsc", enabled: configured.gsc, run: buildGsc },
  ];

  const outcomes: SyncOutcome[] = [];
  await Promise.all(
    builders.map(async (b) => {
      if (!b.enabled) {
        outcomes.push({ reportType: b.name, ok: false, skipped: "not configured" });
        return;
      }
      let built: Built[];
      try {
        built = await b.run();
      } catch (e) {
        outcomes.push({ reportType: b.name, ok: false, error: e instanceof Error ? e.message : String(e) });
        return;
      }
      for (const { parsed, filename } of built) {
        try {
          await prisma.analyticsImport.create({
            data: {
              source: parsed.source,
              reportType: parsed.reportType,
              label: SYNC_LABEL,
              filename,
              periodStart: parsed.periodStart,
              periodEnd: parsed.periodEnd,
              rowCount: parsed.rowCount,
              totals: parsed.totals,
              timeseries: parsed.timeseries,
              topEntities: parsed.topEntities,
              metadata: { warnings: parsed.warnings, via: "api" },
              uploadedById: owner,
            },
          });
          outcomes.push({ reportType: parsed.reportType, ok: true, rowCount: parsed.rowCount });
        } catch (e) {
          outcomes.push({ reportType: parsed.reportType, ok: false, error: e instanceof Error ? e.message : String(e) });
        }
      }
    }),
  );

  await audit("analytics.sync", { actorId: opts.actorId ?? null, diff: { outcomes } });
  return { ran: true, outcomes, configured };
}
