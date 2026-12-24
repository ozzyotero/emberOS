import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Armchair, Download, MapPinned, SearchX, Sparkles, UserCheck } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination, buildQuery } from "@/components/ui/data-table";
import { TerritoryMap } from "@/components/lounge-finder/territory-map";
import { DeleteTerritoryButton, FindsList, SearchProgress } from "@/components/lounge-finder/territory-clients";
import { requireUser, isAdmin } from "@/server/auth";
import { FIND_TYPES, FIND_VIEWS, loadTerritory, type FindView } from "@/server/lounge-finder/load";
import { RELEVANCE_LABEL } from "@/lib/lounge-finder/relevance";
import { cn } from "@/lib/utils";

export const metadata = { title: "Territory" };
export const dynamic = "force-dynamic";

const VIEW_LABEL: Record<FindView, string> = {
  new: "New to you",
  unconfirmed: "Unconfirmed shops",
  review: "Needs review",
  existing: "Already in EmberOS",
  added: "Added",
  dismissed: "Dismissed",
  all: "All",
};

export default async function TerritoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string; type?: string; q?: string; page?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const view = (FIND_VIEWS as readonly string[]).includes(sp.view ?? "") ? (sp.view as FindView) : "new";
  const type = (FIND_TYPES as readonly string[]).includes(sp.type ?? "") ? sp.type : undefined;
  const q = sp.q?.trim() || undefined;
  const data = await loadTerritory(id, { view, type, q, page: Number(sp.page) || 1 });
  if (!data) notFound();
  const { territory: t, counts, jobs } = data;

  const jobsDone = jobs.filter((j) => j.status === "DONE" || j.status === "FAILED").length;
  const failed = jobs.filter((j) => j.status === "FAILED");
  const aiFound = jobs.reduce((s, j) => s + j.found, 0);
  const basePath = `/territories/${t.id}`;
  const baseQuery = { view: view === "new" ? undefined : view, type, q };
  const activeFilters = [type && RELEVANCE_LABEL[type as keyof typeof RELEVANCE_LABEL], q && `"${q}"`].filter(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Lounge Finder" title={t.name} description={t.covers ?? `Searched for "${t.query}".`}>
        <Button variant="outline" size="sm" asChild>
          <Link href="/territories">
            <ArrowLeft className="h-4 w-4" /> Territories
          </Link>
        </Button>
        {(t.createdById === user.id || isAdmin(user)) && <DeleteTerritoryButton id={t.id} name={t.name} />}
        <Button variant="outline" size="sm" asChild>
          <a href={`/api/territories/${t.id}/export`}>
            <Download className="h-4 w-4" /> Export CSV
          </a>
        </Button>
      </PageHeader>

      <SearchProgress done={jobsDone} total={jobs.length} running={t.status === "SEARCHING"} />
      {failed.length > 0 && (
        <p className="text-xs text-amber-300">
          The AI search failed for {failed.map((j) => j.city).join(", ")}: {failed[0]!.error ?? "unknown error"}
        </p>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi icon={MapPinned} label="Found" value={counts.all} hint={`${t.states.join(", ")}`} />
        <Kpi icon={Armchair} label="Cigar lounges" value={data.lounges} hint="with seating, by name or category" />
        <Kpi icon={Sparkles} label="New to you" value={counts.new} hint={aiFound > 0 ? `lounges and cigar shops · ${aiFound} from the AI search` : "lounges and cigar shops not yet in EmberOS"} accent="text-ember-200" />
        <Kpi
          icon={UserCheck}
          label="Already in EmberOS"
          value={counts.existing}
          hint={counts.review > 0 ? `${counts.review} more need your review` : "customers and prospects"}
        />
      </div>

      {data.points.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Map</CardTitle>
            <CardDescription>
              {data.points.length.toLocaleString()} places with a known location. Places the AI found have no pin until they are verified.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TerritoryMap points={data.points} bbox={t.bbox} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <CardTitle className="text-base">
                {VIEW_LABEL[view]} <span className="text-muted-foreground font-normal tabular-nums">· {data.total.toLocaleString()}</span>
              </CardTitle>
              {activeFilters.length > 0 && (
                <p className="text-xs text-muted-foreground pt-1">
                  Filtered by {activeFilters.join(", ")} ·{" "}
                  <Link href={`${basePath}${buildQuery({ view: baseQuery.view }, {})}`} className="text-ember-200 hover:underline">
                    clear
                  </Link>
                </p>
              )}
            </div>
            <form action={basePath} className="flex gap-2 w-full sm:w-auto">
              {view !== "new" && <input type="hidden" name="view" value={view} />}
              {type && <input type="hidden" name="type" value={type} />}
              <Input name="q" defaultValue={q ?? ""} placeholder="Name or city" className="h-8 w-full sm:w-48" aria-label="Search finds" />
              <Button type="submit" variant="outline" size="sm">Search</Button>
            </form>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-3">
            {FIND_VIEWS.map((v) => (
              <Link
                key={v}
                href={`${basePath}${buildQuery({ type, q }, { view: v === "new" ? undefined : v })}`}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-[11px] transition tabular-nums",
                  v === view
                    ? "border-ember-500/50 bg-ember-500/15 text-ember-200"
                    : "border-white/10 text-muted-foreground hover:text-ivory hover:border-white/25",
                )}
              >
                {VIEW_LABEL[v]} {counts[v].toLocaleString()}
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5 pt-2">
            {[undefined, ...FIND_TYPES].map((ty) => (
              <Link
                key={ty ?? "any"}
                href={`${basePath}${buildQuery({ view: baseQuery.view, q }, { type: ty })}`}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-[11px] transition",
                  ty === type
                    ? "border-ember-500/50 bg-ember-500/15 text-ember-200"
                    : "border-white/10 text-muted-foreground hover:text-ivory hover:border-white/25",
                )}
              >
                {ty ? RELEVANCE_LABEL[ty] : "Any type"}
              </Link>
            ))}
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {data.rows.length === 0 ? (
            <div className="text-center py-12 space-y-3">
              <SearchX className="h-8 w-8 mx-auto text-muted-foreground opacity-40" />
              <p className="text-sm text-muted-foreground">
                {view === "new" && !type && !q
                  ? t.status === "SEARCHING"
                    ? "Nothing new yet — the AI search is still running."
                    : "Nothing new here. Everything found is already in EmberOS, added or dismissed."
                  : "Nothing matches this filter."}
              </p>
              <Button variant="outline" size="sm" asChild>
                <Link href="/territories">
                  <ArrowLeft className="h-4 w-4" /> Territories
                </Link>
              </Button>
            </div>
          ) : (
            <>
              <FindsList territoryId={t.id} rows={data.rows} view={view} />
              <Pagination page={data.page} pageCount={data.pageCount} total={data.total} basePath={basePath} baseQuery={baseQuery} noun="places" />
            </>
          )}
        </CardContent>
      </Card>

      <p className="text-[11px] text-muted-foreground">
        Listing data: Overture Maps Foundation, overturemaps.org. &quot;Unconfirmed shops&quot; are listings filed as tobacco shops
        with no clear cigar name — a few are premium tobacconists, most are not, so they are kept out of the main list.
      </p>
    </div>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  hint,
  accent,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  hint?: string;
  accent?: string;
}) {
  return (
    <Card>
      <CardContent className="p-5 space-y-2">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Icon className={cn("h-4 w-4", accent ?? "text-ember-300/80")} />
          <span className="text-[10px] uppercase tracking-wider">{label}</span>
        </div>
        <div className={cn("font-display text-3xl tracking-tight tabular-nums", accent ?? "text-ivory")}>{value.toLocaleString()}</div>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}
