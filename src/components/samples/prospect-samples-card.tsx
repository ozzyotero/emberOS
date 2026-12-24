"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Package, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { logProspectSample } from "@/server/actions/samples";
import {
  DEFAULT_FOLLOW_UP_DAYS,
  METHOD_LABEL,
  SAMPLE_METHODS,
  addDaysYmd,
  isFollowUpOverdue,
  type SampleMethod,
} from "@/lib/samples";
import type { SampleRow } from "@/server/samples";
import { SampleOutcomeBadge } from "./sample-outcome-badge";
import { SampleOutcomeControl } from "./sample-outcome-control";

const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const localToday = () => new Date().toLocaleDateString("en-CA");

export function ProspectSamplesCard({ prospectId, samples }: { prospectId: string; samples: SampleRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [sentDate, setSentDate] = useState(localToday);
  const [followUpDate, setFollowUpDate] = useState(() => addDaysYmd(localToday(), DEFAULT_FOLLOW_UP_DAYS));
  const [followUpTouched, setFollowUpTouched] = useState(false);
  const [method, setMethod] = useState<SampleMethod>("IN_PERSON");
  const [cigarCount, setCigarCount] = useState("");
  const [contents, setContents] = useState("");
  const [cost, setCost] = useState("");

  function changeSentDate(v: string) {
    setSentDate(v);
    // Keep the follow-up a week out until the rep picks their own date
    if (!followUpTouched) setFollowUpDate(addDaysYmd(v, DEFAULT_FOLLOW_UP_DAYS));
  }

  function submit() {
    const count = Number(cigarCount);
    if (!Number.isInteger(count) || count < 1) {
      toast.error("Enter how many cigars you left.");
      return;
    }
    const costNum = cost.trim() === "" ? null : Number(cost);
    if (costNum != null && (!Number.isFinite(costNum) || costNum < 0)) {
      toast.error("Cost must be a number.");
      return;
    }
    startTransition(async () => {
      const r = await logProspectSample({
        prospectId,
        sentDate,
        method,
        cigarCount: count,
        contents: contents || null,
        costUsd: costNum,
        followUpDate: followUpDate || null,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(followUpDate ? "Samples logged — follow-up task created." : "Samples logged.");
      setCigarCount("");
      setContents("");
      setCost("");
      setFollowUpTouched(false);
      setOpen(false);
      router.refresh();
    });
  }

  const now = new Date();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {samples.length === 0
            ? "No samples on record. Log a drop to get a follow-up task automatically."
            : `${samples.length} sample drop${samples.length === 1 ? "" : "s"} on record.`}
        </p>
        <Button variant={open ? "ghost" : "outline"} size="sm" onClick={() => setOpen((s) => !s)}>
          <Plus className="h-3.5 w-3.5" />
          {open ? "Cancel" : "Log samples"}
        </Button>
      </div>

      {open && (
        <div className="rounded-lg border border-white/[0.06] bg-ink-900/40 p-3 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Date</Label>
              <Input type="date" value={sentDate} onChange={(e) => changeSentDate(e.target.value)} className="h-9 text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">How</Label>
              <Select value={method} onValueChange={(v) => setMethod(v as SampleMethod)}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SAMPLE_METHODS.map((m) => (
                    <SelectItem key={m} value={m}>{METHOD_LABEL[m]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Cigars</Label>
              <Input type="number" min={1} value={cigarCount} onChange={(e) => setCigarCount(e.target.value)} placeholder="5" className="h-9 text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Cost (optional)</Label>
              <Input type="number" min={0} step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="32.50" className="h-9 text-xs" />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Which cigars</Label>
            <Input value={contents} onChange={(e) => setContents(e.target.value)} placeholder="2 Maduro, 2 Habano, 1 Cosecha Dorada" className="text-xs" />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Follow up on</Label>
            <Input
              type="date"
              value={followUpDate}
              onChange={(e) => {
                setFollowUpDate(e.target.value);
                setFollowUpTouched(true);
              }}
              className="h-9 text-xs"
            />
            <p className="text-[11px] text-muted-foreground">
              Creates a follow-up task for that day. Clear the date to skip it.
            </p>
          </div>
          <div className="flex justify-end">
            <Button variant="gold" size="sm" onClick={submit} disabled={pending}>
              {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Package className="h-3.5 w-3.5" />} Save samples
            </Button>
          </div>
        </div>
      )}

      {samples.length > 0 && (
        <ul className="divide-y divide-white/[0.04]">
          {samples.map((s) => (
            <li key={s.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-ivory">
                    <span className="tabular-nums">{s.cigarCount}</span> cigar{s.cigarCount === 1 ? "" : "s"}
                    {s.contents && <span className="text-muted-foreground"> — {s.contents}</span>}
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">
                    {METHOD_LABEL[s.method]} {fmtDay(s.sentAt)}
                    {s.costUsd != null && ` · $${s.costUsd.toFixed(2)}`}
                    {s.outcome === "PENDING" && s.followUpAt && ` · follow up ${fmtDay(s.followUpAt)}`}
                    {s.loggedBy && ` · ${s.loggedBy}`}
                  </div>
                  {s.outcomeNotes && (
                    <p className="text-[11px] text-muted-foreground mt-1 whitespace-pre-wrap">{s.outcomeNotes}</p>
                  )}
                </div>
                <div className="shrink-0">
                  <SampleOutcomeBadge
                    outcome={s.outcome}
                    overdue={isFollowUpOverdue({ outcome: s.outcome, followUpAt: s.followUpAt ? new Date(s.followUpAt) : null }, now)}
                  />
                </div>
              </div>
              <SampleOutcomeControl sampleId={s.id} outcome={s.outcome} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
