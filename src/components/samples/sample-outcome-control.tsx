"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, RotateCcw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteProspectSample, setSampleOutcome } from "@/server/actions/samples";
import { OUTCOME_LABEL, type SampleOutcome } from "@/lib/samples";

/**
 * Record (or undo) what came of one sample drop. Pending samples show the
 * three outcomes; decided ones show a reopen button.
 */
export function SampleOutcomeControl({
  sampleId,
  outcome,
  canDelete = true,
}: {
  sampleId: string;
  outcome: SampleOutcome;
  canDelete?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [choice, setChoice] = useState<SampleOutcome | null>(null);
  const [notes, setNotes] = useState("");

  function save(next: SampleOutcome, withNotes: string | null) {
    startTransition(async () => {
      const r = await setSampleOutcome({ sampleId, outcome: next, notes: withNotes });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(next === "PENDING" ? "Reopened." : `Marked ${OUTCOME_LABEL[next].toLowerCase()}.`);
      setChoice(null);
      setNotes("");
      router.refresh();
    });
  }

  function remove() {
    if (!confirm("Delete this sample record? Its open follow-up task is deleted too.")) return;
    startTransition(async () => {
      const r = await deleteProspectSample(sampleId);
      if (!r.ok) toast.error(r.error);
      else {
        toast.success("Sample deleted.");
        router.refresh();
      }
    });
  }

  const deleteButton = canDelete && (
    <button
      type="button"
      onClick={remove}
      disabled={pending}
      aria-label="Delete sample record"
      className="p-1.5 -m-1 text-muted-foreground hover:text-red-300 transition disabled:opacity-50"
    >
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );

  if (outcome !== "PENDING") {
    return (
      <div className="flex items-center gap-2 justify-end">
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => save("PENDING", null)} className="h-7 px-2 text-[11px] text-muted-foreground">
          {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />} Reopen
        </Button>
        {deleteButton}
      </div>
    );
  }

  if (choice) {
    return (
      <div className="flex items-center gap-1.5 justify-end flex-wrap">
        <Input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={choice === "ORDERED" ? "What did they order? (optional)" : "Why? (optional)"}
          className="h-7 text-[11px] w-44"
          autoFocus
          onKeyDown={(e) => e.key === "Enter" && save(choice, notes)}
        />
        <Button variant="gold" size="sm" disabled={pending} onClick={() => save(choice, notes)} className="h-7 px-2 text-[11px]">
          {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} {OUTCOME_LABEL[choice]}
        </Button>
        <button
          type="button"
          onClick={() => setChoice(null)}
          disabled={pending}
          aria-label="Cancel"
          className="p-1.5 -m-1 text-muted-foreground hover:text-ivory transition"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 justify-end flex-wrap">
      <Button variant="outline" size="sm" disabled={pending} onClick={() => setChoice("ORDERED")} className="h-7 px-2 text-[11px] border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10">
        Ordered
      </Button>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => setChoice("DECLINED")} className="h-7 px-2 text-[11px]">
        Declined
      </Button>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => setChoice("NO_REPLY")} className="h-7 px-2 text-[11px]">
        No reply
      </Button>
      {deleteButton}
    </div>
  );
}
