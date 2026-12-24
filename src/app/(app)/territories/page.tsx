import Link from "next/link";
import { Database, Loader2, MapPinned, Sparkles, Target } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RegionSearchClient } from "@/components/lounge-finder/region-search-client";
import { requireUser } from "@/server/auth";
import { loadTerritories } from "@/server/lounge-finder/load";

export const metadata = { title: "Lounge Finder" };
export const dynamic = "force-dynamic";
// Working out the area is one AI call; filling a territory from the base list is database-only.
export const maxDuration = 60;

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export default async function TerritoriesPage() {
  await requireUser();
  const { territories, baseList, agent } = await loadTerritories();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CRM"
        title="Lounge Finder"
        description="Name a region and get its cigar lounges and premium tobacconists — checked against the customers and prospects you already have."
      >
        <Button variant="outline" size="sm" asChild>
          <Link href="/prospects">
            <Target className="h-4 w-4" /> Prospects
          </Link>
        </Button>
      </PageHeader>

      <div className="max-w-4xl">
        <RegionSearchClient />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your territories</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {territories.length === 0 ? (
            <div className="text-center py-12 space-y-3">
              <MapPinned className="h-8 w-8 mx-auto text-muted-foreground opacity-40" />
              <p className="text-sm text-muted-foreground">No territories yet. Type a region above to search your first one.</p>
            </div>
          ) : (
            <div className="overflow-x-auto -mx-2">
              <table className="w-full text-sm min-w-[560px]">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-muted-foreground text-left">
                    <th className="font-normal px-2 pb-2">Territory</th>
                    <th className="font-normal px-2 pb-2 text-right">Found</th>
                    <th className="font-normal px-2 pb-2 text-right">New to you</th>
                    <th className="font-normal px-2 pb-2 text-right">Added</th>
                    <th className="font-normal px-2 pb-2 hidden md:table-cell">Searched</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {territories.map((t) => (
                    <tr key={t.id} className="hover:bg-white/[0.02]">
                      <td className="px-2 py-2.5">
                        <Link href={`/territories/${t.id}`} className="text-ivory hover:text-ember-200 font-medium">
                          {t.name}
                        </Link>
                        <span className="text-xs text-muted-foreground"> · {t.states.join(", ")}</span>
                        {t.status === "SEARCHING" && (
                          <span className="ml-2 inline-flex items-center gap-1 text-[11px] text-ember-200">
                            <Loader2 className="h-3 w-3 animate-spin" /> AI searching ({t.openJobs} to go)
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-muted-foreground">{t.found.toLocaleString()}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-ivory">{t.fresh.toLocaleString()}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-muted-foreground">{t.added.toLocaleString()}</td>
                      <td className="px-2 py-2.5 text-xs text-muted-foreground hidden md:table-cell">
                        {t.lastSearchedAt ? fmtDay(t.lastSearchedAt) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid sm:grid-cols-2 gap-4 max-w-4xl">
        <Card>
          <CardContent className="p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Database className="h-4 w-4 text-ember-300/80" />
              <span className="text-[10px] uppercase tracking-wider">Base list</span>
            </div>
            <div className="font-display text-2xl text-ivory tabular-nums">{baseList.listings.toLocaleString()}</div>
            <p className="text-[11px] text-muted-foreground">
              {baseList.listings > 0
                ? `US cigar and tobacco businesses from Overture Maps (release ${baseList.release}${baseList.importedAt ? `, loaded ${fmtDay(baseList.importedAt)}` : ""}).`
                : "Not loaded yet — see docs/LOUNGE-FINDER.md. Until then only the AI search runs."}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Sparkles className="h-4 w-4 text-ember-300/80" />
              <span className="text-[10px] uppercase tracking-wider">AI city searches this month</span>
            </div>
            <div className="font-display text-2xl text-ivory tabular-nums">
              {agent.used} <span className="text-sm text-muted-foreground">/ {agent.cap}</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Each is a paid web search. Up to {agent.perTerritory} per territory; searching stops at the monthly limit.
            </p>
          </CardContent>
        </Card>
      </div>

      <p className="text-[11px] text-muted-foreground">
        Listing data: Overture Maps Foundation, overturemaps.org (includes data from Meta, Microsoft and Foursquare). Maps ©
        OpenStreetMap contributors.
      </p>
    </div>
  );
}
