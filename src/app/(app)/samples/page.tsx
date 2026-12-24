import Link from "next/link";
import { AlarmClock, CircleDollarSign, Hourglass, Package, Target, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Pagination, buildQuery } from "@/components/ui/data-table";
import { SampleOutcomeBadge } from "@/components/samples/sample-outcome-badge";
import { SampleOutcomeControl } from "@/components/samples/sample-outcome-control";
import { requireUser } from "@/server/auth";
import { SAMPLE_VIEWS, loadSampleList, type SampleView } from "@/server/samples";
import { METHOD_LABEL, isFollowUpOverdue } from "@/lib/samples";
import { cn } from "@/lib/utils";

export const metadata = { title: "Samples" };
export const dynamic = "force-dynamic";

const VIEW_LABEL: Record<SampleView, string> = {
  all: "All",
  awaiting: "Awaiting outcome",
  overdue: "Follow-up overdue",
  ordered: "Ordered",
  declined: "Declined",
  no_reply: "No reply",
};

const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const fmtUsd = (v: number) =>
  Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(v);

export default async function SamplesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; page?: string }>;
}) {
  await requireUser();
  const sp = await searchParams;
  const view = (SAMPLE_VIEWS as readonly string[]).includes(sp.view ?? "") ? (sp.view as SampleView) : "all";
  const { rows, total, page, pageCount, summary } = await loadSampleList({
    view,
    page: Number(sp.page) || 1,
  });
  const now = new Date();
  const baseQuery = { view: view === "all" ? undefined : view };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CRM"
        title="Samples"
        description="Every cigar left with a prospect, the follow-up that's due, and whether it turned into an order."
      >
        <Button variant="outline" size="sm" asChild>
          <Link href="/prospects/funnel">
            <TrendingUp className="h-4 w-4" /> Scouting funnel
          </Link>
        </Button>
        <Button variant="gold" size="sm" asChild>
          <Link href="/prospects">
            <Target className="h-4 w-4" /> Pick a prospect
          </Link>
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi icon={Hourglass} label="Awaiting outcome" value={String(summary.awaiting)} />
        <Kpi
          icon={AlarmClock}
          label="Follow-ups overdue"
          value={String(summary.overdue)}
          accent={summary.overdue > 0 ? "text-amber-300" : undefined}
        />
        <Kpi
          icon={TrendingUp}
          label="Samples that ordered"
          value={summary.orderRate == null ? "—" : `${Math.round(summary.orderRate * 100)}%`}
          hint={summary.orderRate == null ? "No outcomes recorded yet" : `${summary.ordered} of ${summary.ordered + summary.declined + summary.noReply} decided`}
        />
        <Kpi
          icon={CircleDollarSign}
          label="Sample cost per order"
          value={summary.costPerOrder == null ? "—" : fmtUsd(summary.costPerOrder)}
          hint={summary.costUsd > 0 ? `${fmtUsd(summary.costUsd)} spent on ${summary.cigars} cigars` : "Add a cost when logging samples"}
        />
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-baseline justify-between gap-3 flex-wrap">
            <CardTitle className="text-base">Sample drops</CardTitle>
            {view !== "all" && (
              <p className="text-xs text-muted-foreground">
                Showing: {VIEW_LABEL[view].toLowerCase()} ·{" "}
                <Link href="/samples" className="text-ember-300 hover:underline">clear</Link>
              </p>
            )}
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {SAMPLE_VIEWS.map((v) => (
              <Link
                key={v}
                href={`/samples${buildQuery({}, { view: v === "all" ? undefined : v })}`}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs transition",
                  v === view
                    ? "border-ember-500/40 bg-ember-500/10 text-ember-200"
                    : "border-white/10 text-muted-foreground hover:text-ivory",
                )}
              >
                {VIEW_LABEL[v]}
              </Link>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {rows.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <Package className="h-8 w-8 mx-auto text-muted-foreground opacity-40" />
              <p className="text-sm text-muted-foreground">
                {view === "all"
                  ? "No samples logged yet. Open a prospect and use “Log samples” — the follow-up task is created for you."
                  : "Nothing in this view."}
              </p>
              {view === "all" && (
                <Button variant="gold" size="sm" asChild>
                  <Link href="/prospects">
                    <Target className="h-4 w-4" /> Pick a prospect
                  </Link>
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto -mx-2">
              <table className="w-full text-sm min-w-[880px]">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground border-b border-white/[0.06]">
                    <th className="px-2 py-2 font-medium">Prospect</th>
                    <th className="px-2 py-2 font-medium">Sent</th>
                    <th className="px-2 py-2 font-medium">Samples</th>
                    <th className="px-2 py-2 font-medium hidden lg:table-cell">Cost</th>
                    <th className="px-2 py-2 font-medium">Follow-up</th>
                    <th className="px-2 py-2 font-medium">Outcome</th>
                    <th className="px-2 py-2 font-medium text-right">Record</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {rows.map((s) => {
                    const overdue = isFollowUpOverdue(
                      { outcome: s.outcome, followUpAt: s.followUpAt ? new Date(s.followUpAt) : null },
                      now,
                    );
                    return (
                      <tr key={s.id} className="align-top">
                        <td className="px-2 py-3">
                          <Link href={`/prospects/${s.prospectId}`} className="text-ivory hover:text-ember-200 transition">
                            {s.businessName}
                          </Link>
                          <div className="text-xs text-muted-foreground">
                            {[s.city, s.state].filter(Boolean).join(", ") || "—"}
                          </div>
                        </td>
                        <td className="px-2 py-3 whitespace-nowrap">
                          <div className="tabular-nums">{fmtDay(s.sentAt)}</div>
                          <div className="text-xs text-muted-foreground">{METHOD_LABEL[s.method]}</div>
                        </td>
                        <td className="px-2 py-3">
                          <div className="tabular-nums">{s.cigarCount}</div>
                          {s.contents && <div className="text-xs text-muted-foreground max-w-[220px]">{s.contents}</div>}
                        </td>
                        <td className="px-2 py-3 tabular-nums hidden lg:table-cell">
                          {s.costUsd != null ? `$${s.costUsd.toFixed(2)}` : "—"}
                        </td>
                        <td className={cn("px-2 py-3 whitespace-nowrap tabular-nums", overdue && "text-amber-300")}>
                          {s.outcome === "PENDING" ? (s.followUpAt ? fmtDay(s.followUpAt) : "None set") : "—"}
                        </td>
                        <td className="px-2 py-3">
                          <SampleOutcomeBadge outcome={s.outcome} overdue={overdue} />
                          {s.outcomeNotes && (
                            <div className="text-xs text-muted-foreground mt-1 max-w-[200px]">{s.outcomeNotes}</div>
                          )}
                        </td>
                        <td className="px-2 py-3">
                          <SampleOutcomeControl sampleId={s.id} outcome={s.outcome} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pagination page={page} pageCount={pageCount} total={total} basePath="/samples" baseQuery={baseQuery} noun="samples" />
        </CardContent>
      </Card>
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
  value: string;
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
        <div className={cn("font-display text-3xl tracking-tight tabular-nums", accent ?? "text-ivory")}>{value}</div>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}
