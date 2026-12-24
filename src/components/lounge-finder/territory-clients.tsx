"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, Globe, Instagram, Loader2, Mail, Phone, Plus, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RELEVANCE_LABEL, type Relevance } from "@/lib/lounge-finder/relevance";
import { addFindsToProspects, deleteTerritory, dismissFinds, resolveReview } from "@/server/actions/lounge-finder";
import type { FindRow } from "@/server/lounge-finder/load";

/** While the AI is still searching, pull fresh results every 15 seconds. */
export function SearchProgress({ done, total, running }: { done: number; total: number; running: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(t);
  }, [running, router]);
  if (!running) return null;
  return (
    <div className="rounded-md border border-ember-500/25 bg-ember-500/[0.06] px-3 py-2 text-xs text-ivory/90 flex items-center gap-2">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-ember-300 shrink-0" />
      <span>
        The AI is searching the web for places the list is missing — {done} of {total} {total === 1 ? "city" : "cities"} done.
        New finds appear here on their own; you can close this page.
      </span>
    </div>
  );
}

export function DeleteTerritoryButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      className="text-red-300 hover:text-red-200 border-red-500/30"
      onClick={() => {
        if (!confirm(`Delete the "${name}" territory and its list of finds? Prospects you already added stay in the pipeline.`)) return;
        startTransition(async () => {
          const r = await deleteTerritory(id);
          if (!r.ok) {
            toast.error(r.error);
            return;
          }
          toast.success("Territory deleted.");
          router.push("/territories");
          router.refresh();
        });
      }}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
      Delete
    </Button>
  );
}

const host = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/.*$/, "");

export function FindsList({ territoryId, rows, view }: { territoryId: string; rows: FindRow[]; view: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const addable = rows.filter((r) => r.decision === "PENDING" && r.match === "NEW");
  const allSelected = addable.length > 0 && addable.every((r) => selected.has(r.id));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function add(ids: string[]) {
    startTransition(async () => {
      const r = await addFindsToProspects(territoryId, ids);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`${r.added} added to prospects${r.skipped > 0 ? ` · ${r.skipped} skipped` : ""}.`);
      setSelected(new Set());
      router.refresh();
    });
  }

  function dismiss(ids: string[]) {
    startTransition(async () => {
      const r = await dismissFinds(territoryId, ids);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`${r.dismissed} dismissed.`);
      setSelected(new Set());
      router.refresh();
    });
  }

  function review(id: string, same: boolean) {
    startTransition(async () => {
      const r = await resolveReview(id, same);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(same ? "Marked as the same business." : "Marked as a different business — you can add it now.");
      router.refresh();
    });
  }

  const ids = [...selected];

  return (
    <div className="space-y-1">
      {addable.length > 0 && (
        <div className="flex items-center gap-3 py-2 border-b border-white/[0.05] flex-wrap">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={() => setSelected(allSelected ? new Set() : new Set(addable.map((r) => r.id)))}
            aria-label="Select every new place on this page"
            className="h-4 w-4 rounded border-white/20 bg-transparent accent-[#c69437] cursor-pointer"
          />
          {selected.size > 0 ? (
            <>
              <span className="text-[11px] text-ivory">{selected.size} selected</span>
              <Button variant="gold" size="sm" disabled={pending} onClick={() => add(ids)}>
                {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                Add to prospects
              </Button>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => dismiss(ids)}>
                <X className="h-3 w-3" /> Not a fit
              </Button>
            </>
          ) : (
            <span className="text-[11px] text-muted-foreground">Select places to add them to your prospects</span>
          )}
        </div>
      )}

      <ul className="divide-y divide-white/[0.04]">
        {rows.map((r) => {
          const canAdd = r.decision === "PENDING" && r.match === "NEW";
          return (
            <li key={r.id} className="py-3 flex items-start gap-3">
              {addable.length > 0 && (
                <input
                  type="checkbox"
                  checked={selected.has(r.id)}
                  disabled={!canAdd}
                  onChange={() => toggle(r.id)}
                  aria-label={`Select ${r.name}`}
                  className="mt-1 h-4 w-4 rounded border-white/20 bg-transparent accent-[#c69437] cursor-pointer disabled:opacity-30"
                />
              )}
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium text-ivory">{r.name}</span>
                  <Badge variant={r.relevance === "tobacco_shop" ? "outline" : "gold"} className="text-[10px]">
                    {RELEVANCE_LABEL[r.relevance as Relevance] ?? r.relevance}
                  </Badge>
                  {r.source === "agent" && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-ember-200">
                      <Sparkles className="h-3 w-3" /> AI search
                    </span>
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  {[r.street, r.city, r.state].filter(Boolean).join(", ") || "No address on file"}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ivory/80">
                  {r.phone && (
                    <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1 hover:text-ember-200">
                      <Phone className="h-3 w-3" /> {r.phone}
                    </a>
                  )}
                  {r.email && (
                    <span className="inline-flex items-center gap-1 break-all">
                      <Mail className="h-3 w-3" /> {r.email}
                    </span>
                  )}
                  {r.website && (
                    <a href={r.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-ember-200 break-all">
                      <Globe className="h-3 w-3" /> {host(r.website)}
                    </a>
                  )}
                  {r.instagram && (
                    <a href={r.instagram} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-ember-200">
                      <Instagram className="h-3 w-3" /> Instagram
                    </a>
                  )}
                  {r.sourceUrl && (
                    <a href={r.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-muted-foreground hover:text-ember-200">
                      <ExternalLink className="h-3 w-3" /> Source
                    </a>
                  )}
                </div>
                {r.note && <p className="text-xs text-muted-foreground">{r.note}</p>}

                {r.match === "REVIEW" && r.decision === "PENDING" && (
                  <div className="rounded-md border border-amber-500/25 bg-amber-500/[0.06] p-2.5 text-xs text-ivory space-y-2">
                    <div>
                      {r.matchReason}
                      {r.known && (
                        <>
                          {": "}
                          <Link
                            href={r.known.kind === "customer" ? `/crm/${r.known.id}` : `/prospects/${r.known.id}`}
                            className="text-ember-200 underline underline-offset-2"
                          >
                            {r.known.name}
                            {r.known.city ? ` (${r.known.city})` : ""}
                          </Link>
                        </>
                      )}
                      . Is it the same business?
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" disabled={pending} onClick={() => review(r.id, true)}>
                        <Check className="h-3 w-3" /> Same business
                      </Button>
                      <Button variant="outline" size="sm" disabled={pending} onClick={() => review(r.id, false)}>
                        <X className="h-3 w-3" /> Different
                      </Button>
                    </div>
                  </div>
                )}
                {(r.match === "CUSTOMER" || r.match === "PROSPECT") && r.known && (
                  <div className="text-xs text-emerald-300">
                    Already {r.match === "CUSTOMER" ? "a customer" : "a prospect"}:{" "}
                    <Link
                      href={r.known.kind === "customer" ? `/crm/${r.known.id}` : `/prospects/${r.known.id}`}
                      className="underline underline-offset-2"
                    >
                      {r.known.name}
                    </Link>
                    {r.matchReason ? ` · ${r.matchReason.toLowerCase()}` : ""}
                  </div>
                )}
                {r.decision === "ADDED" && r.prospectId && (
                  <Link href={`/prospects/${r.prospectId}`} className="text-xs text-emerald-300 underline underline-offset-2">
                    Added — open prospect
                  </Link>
                )}
                {r.decision === "DISMISSED" && view !== "dismissed" && (
                  <span className="text-xs text-muted-foreground">Dismissed</span>
                )}
              </div>
              {canAdd && (
                <Button variant="outline" size="sm" disabled={pending} onClick={() => add([r.id])} className="shrink-0">
                  <Plus className="h-3 w-3" /> Add
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
