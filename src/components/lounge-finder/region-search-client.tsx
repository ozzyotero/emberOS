"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MapPinned, Search } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findLounges, lookUpRegion } from "@/server/actions/lounge-finder";
import type { ResolvedRegion } from "@/lib/lounge-finder/region";
import type { RegionPreview } from "@/server/lounge-finder/search";

const EXAMPLES = ["South Florida", "Georgia", "Tampa Bay", "Savannah, GA", "33139"];

/** Type a region in plain words → confirm the area → search. */
export function RegionSearchClient() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [looking, startLookup] = useTransition();
  const [starting, startSearch] = useTransition();
  const [found, setFound] = useState<{ query: string; region: ResolvedRegion; preview: RegionPreview; baseListEmpty: boolean } | null>(null);

  function lookUp(text: string) {
    const q = text.trim();
    if (!q) return;
    setFound(null);
    startLookup(async () => {
      const r = await lookUpRegion(q);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setFound({ query: q, region: r.region, preview: r.preview, baseListEmpty: r.baseListEmpty });
    });
  }

  function search() {
    if (!found) return;
    startSearch(async () => {
      const r = await findLounges(found.query, found.region);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`Searching ${found.region.label}.`);
      router.push(`/territories/${r.id}`);
    });
  }

  const p = found?.preview;

  return (
    <Card className="border-ember-500/25">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MapPinned className="h-4 w-4 text-ember-300" /> Where do you want to find lounges?
        </CardTitle>
        <CardDescription>
          Name a state, a region, a metro area, a city or a ZIP code. You&apos;ll see the area before anything is searched.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookUp(query);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="South Florida"
            maxLength={200}
            className="flex-1"
            aria-label="Region to search"
          />
          <Button type="submit" variant={found ? "outline" : "gold"} disabled={looking || starting || !query.trim()}>
            {looking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {looking ? "Working out the area…" : "Look up area"}
          </Button>
        </form>

        {!found && !looking && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            Try:
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                className="rounded-md border border-white/10 px-2.5 py-1 hover:text-ivory hover:border-white/25"
                onClick={() => {
                  setQuery(ex);
                  lookUp(ex);
                }}
              >
                {ex}
              </button>
            ))}
          </div>
        )}

        {found && p && (
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-4 space-y-3">
            <div>
              <div className="text-sm font-medium text-ivory">
                {found.region.label} <span className="text-muted-foreground font-normal">· {found.region.states.join(", ")}</span>
              </div>
              <p className="text-xs text-ivory/80 mt-1">{found.region.covers}</p>
            </div>

            {found.baseListEmpty ? (
              <p className="text-xs text-amber-300">
                The base list of cigar businesses hasn&apos;t been loaded yet, so only the AI search will run. See docs/LOUNGE-FINDER.md.
              </p>
            ) : (
              <p className="text-xs text-ivory/90 tabular-nums">
                <span className="text-ivory font-medium">{p.total.toLocaleString()}</span> places on the base list:{" "}
                {p.lounges.toLocaleString()} cigar lounges, {p.cigarShops.toLocaleString()} cigar shops,{" "}
                {p.unconfirmed.toLocaleString()} unconfirmed tobacco shops.
              </p>
            )}

            <p className="text-xs text-muted-foreground">
              {p.agentSearches > 0 ? (
                <>
                  Then the AI searches the web in {p.agentSearches} {p.agentSearches === 1 ? "city" : "cities"} for places the list
                  is missing ({found.region.cities.slice(0, p.agentSearches).map((c) => c.name).join(", ")}). That takes about a
                  minute per city and keeps running if you close this page.
                </>
              ) : (
                "No AI web searches will run — this month's limit is used up or no cities were identified."
              )}
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="gold" onClick={search} disabled={starting || (found.baseListEmpty && p.agentSearches === 0)}>
                {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                Find lounges
              </Button>
              <Button variant="ghost" className="text-muted-foreground" onClick={() => setFound(null)} disabled={starting}>
                Not the right area
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
