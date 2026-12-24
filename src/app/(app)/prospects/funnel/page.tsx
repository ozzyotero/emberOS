import Link from "next/link";
import { ArrowLeft, Filter, Package } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/server/auth";
import { FUNNEL_RANGES, loadFunnelReport, type FunnelRangeKey } from "@/server/prospecting-funnel";
import { FUNNEL_STEPS, STEP_LABEL, type FunnelRow } from "@/lib/funnel";
import { cn } from "@/lib/utils";

export const metadata = { title: "Scouting funnel" };
export const dynamic = "force-dynamic";

const fmtUsd = (v: number) =>
  Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(v);

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");

const STEP_HINT = {
  found: "Prospects added in this period",
  contacted: "A call, visit, email or text is logged, or they moved past Qualified",
  sampled: "Samples were logged or the stage says so",
  ordered: "Has an invoice or reached First order",
  reordered: "Two or more invoices, or an active customer",
} as const;

export default async function ScoutingFunnelPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  await requireUser();
  const sp = await searchParams;
  const range = (FUNNEL_RANGES.find((r) => r.key === sp.range)?.key ?? "all") as FunnelRangeKey;
  const report = await loadFunnelReport(range);
  const t = report.totals;

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="text-muted-foreground -ml-2">
        <Link href="/prospects">
          <ArrowLeft className="h-4 w-4" /> All prospects
        </Link>
      </Button>

      <PageHeader
        eyebrow="CRM"
        title="Scouting funnel"
        description="Of the accounts you found, how many were contacted, sampled, ordered and reordered — and which scouting is paying off."
      >
        <Button variant="outline" size="sm" asChild>
          <Link href="/samples">
            <Package className="h-4 w-4" /> Samples
          </Link>
        </Button>
      </PageHeader>

      <div className="flex gap-1.5 flex-wrap">
        {FUNNEL_RANGES.map((r) => (
          <Link
            key={r.key}
            href={r.key === "all" ? "/prospects/funnel" : `/prospects/funnel?range=${r.key}`}
            className={cn(
              "rounded-full border px-3 py-1 text-xs transition",
              r.key === range
                ? "border-ember-500/40 bg-ember-500/10 text-ember-200"
                : "border-white/10 text-muted-foreground hover:text-ivory",
            )}
          >
            {r.label}
          </Link>
        ))}
      </div>

      {t.found === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <Filter className="h-8 w-8 mx-auto text-muted-foreground opacity-40" />
            <p className="text-sm text-muted-foreground">
              No prospects were added in this period. Try a longer range, or add some from Find accounts.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">The funnel</CardTitle>
              <CardDescription>
                Counts prospects added {report.since ? `since ${report.since.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : "at any time"}, by how far each has got since. Archived prospects are left out.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {FUNNEL_STEPS.map((step, i) => {
                const prev = i === 0 ? null : t[FUNNEL_STEPS[i - 1]!];
                return (
                  <div key={step} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-ivory">{STEP_LABEL[step]}</span>
                      <span className="tabular-nums text-ivory">
                        {t[step]}
                        <span className="text-xs text-muted-foreground ml-2">{pct(t[step], t.found)} of found</span>
                        {prev != null && step !== "ordered" && (
                          <span className="text-xs text-muted-foreground ml-2 hidden sm:inline">
                            · {pct(t[step], prev)} of {STEP_LABEL[FUNNEL_STEPS[i - 1]!].toLowerCase()}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/[0.05] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-ember-500/70"
                        style={{ width: `${Math.max(t[step] > 0 ? 1.5 : 0, (t[step] / t.found) * 100)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">{STEP_HINT[step]}</p>
                  </div>
                );
              })}
              <p className="text-xs text-muted-foreground pt-2 border-t border-white/[0.05]">
                Revenue from these accounts so far: <span className="text-ivory tabular-nums">{fmtUsd(t.revenue)}</span>. An
                account can order without ever being sampled, so Ordered is not a share of Sampled.
              </p>
            </CardContent>
          </Card>

          <Breakdown
            title="By source"
            description="Where each prospect came from, read from the tag set when it was added."
            rows={report.bySource}
            first="Source"
          />
          <Breakdown
            title="By ICP score"
            description="Whether higher-scoring accounts really convert better."
            rows={report.byIcp}
            first="ICP tier"
          />
          <Breakdown title="By state" description="The busiest states; the rest are grouped as Other." rows={report.byState} first="State" />
        </>
      )}
    </div>
  );
}

function Breakdown({
  title,
  description,
  rows,
  first,
}: {
  title: string;
  description: string;
  rows: FunnelRow[];
  first: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto -mx-2">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground border-b border-white/[0.06]">
                <th className="px-2 py-2 font-medium">{first}</th>
                {FUNNEL_STEPS.map((s) => (
                  <th key={s} className="px-2 py-2 font-medium text-right">{STEP_LABEL[s]}</th>
                ))}
                <th className="px-2 py-2 font-medium text-right">Order rate</th>
                <th className="px-2 py-2 font-medium text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {rows.map((r) => (
                <tr key={r.label}>
                  <td className="px-2 py-2.5 text-ivory">{r.label}</td>
                  {FUNNEL_STEPS.map((s) => (
                    <td key={s} className="px-2 py-2.5 text-right tabular-nums">{r[s]}</td>
                  ))}
                  <td className="px-2 py-2.5 text-right tabular-nums">
                    {r.orderRate == null ? "—" : `${Math.round(r.orderRate * 100)}%`}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmtUsd(r.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
