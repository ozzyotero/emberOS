"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ClipboardPaste, Loader2, Mic, ScanText, Square, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  INVENTORY_TEXT_MAX,
  MAX_PACKAGES,
  REASONS,
  REASON_LABEL,
  safeReason,
  signed,
  type ProposedChange,
  type Reason,
} from "@/lib/inventory-text";
import { applyInventoryChanges, readInventoryText, transcribeInventoryNote } from "@/server/actions/inventory-text";

/**
 * Paste, type or dictate a stock update. The AI proposes changes, the rep
 * checks and edits them, and only "Apply" saves anything.
 */
export function InventoryTextCard() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [reading, startReading] = useTransition();
  const [saving, startSaving] = useTransition();
  const [rows, setRows] = useState<ProposedChange[] | null>(null);
  const [unclear, setUnclear] = useState<string[]>([]);

  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  function read() {
    startReading(async () => {
      const r = await readInventoryText(text);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setRows(r.changes);
      setUnclear(r.unclear);
      if (r.changes.length === 0) toast("No stock changes found in that text.");
    });
  }

  function apply() {
    if (!rows?.length) return;
    startSaving(async () => {
      const r = await applyInventoryChanges({
        changes: rows.map((c) => ({ itemId: c.itemId, before: c.before, after: c.after, reason: c.reason, quote: c.quote })),
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`Inventory updated: ${r.count} SKU${r.count === 1 ? "" : "s"}.`);
      setRows(null);
      setUnclear([]);
      setText("");
      router.refresh();
    });
  }

  const edit = (itemId: string, patch: Partial<ProposedChange>) =>
    setRows((prev) => prev?.map((c) => (c.itemId === itemId ? { ...c, ...patch } : c)) ?? null);

  async function paste() {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) return void toast("The clipboard is empty.");
      setText((t) => (t.trim() ? `${t.trim()}\n${clip}` : clip).slice(0, INVENTORY_TEXT_MAX));
    } catch {
      toast.error("Couldn't read the clipboard. Tap the box and paste instead.");
    }
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        void sendRecording(mime);
      };
      recRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      toast.error("Microphone unavailable. Check the permission in your browser settings.");
    }
  }

  function stopRecording() {
    if (!recRef.current || recRef.current.state === "inactive") return;
    setRecording(false);
    recRef.current.stop();
  }

  async function sendRecording(mime: string) {
    const blob = new Blob(chunksRef.current, { type: mime });
    if (blob.size < 1000) return void toast("That was too short. Tap the mic, speak, then tap stop.");
    setTranscribing(true);
    try {
      const fd = new FormData();
      fd.append("audio", new File([blob], `inventory.${mime.includes("webm") ? "webm" : "mp4"}`, { type: mime }));
      const r = await transcribeInventoryNote(fd);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setText((t) => (t.trim() ? `${t.trim()}\n${r.text}` : r.text).slice(0, INVENTORY_TEXT_MAX));
      toast.success("Added what you said. Check it, then read it.");
    } finally {
      setTranscribing(false);
    }
  }

  const busy = reading || saving || transcribing;
  const changed = rows?.filter((c) => c.after !== c.before) ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ScanText className="h-4 w-4 text-ember-300" />
          Update from text or voice
        </CardTitle>
        <CardDescription>
          Paste a stock list, type a note, or tap the mic and say it. You see every change before anything is saved.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setRows(null);
          }}
          rows={5}
          maxLength={INVENTORY_TEXT_MAX}
          disabled={busy}
          aria-label="Inventory update"
          placeholder={"e.g. Received 20 boxes of Maduro. We have 30 Habano 5-packs. Gave 2 Connecticut 5-packs as samples."}
          className="text-base md:text-sm"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={reading || saving || transcribing}
            onClick={recording ? stopRecording : startRecording}
            className={cn(recording && "border-red-400/60 text-red-300")}
          >
            {transcribing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : recording ? (
              <Square className="h-3.5 w-3.5" />
            ) : (
              <Mic className="h-3.5 w-3.5" />
            )}
            {transcribing ? "Writing it down" : recording ? "Stop" : "Speak"}
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={busy || recording} onClick={paste}>
            <ClipboardPaste className="h-3.5 w-3.5" /> Paste
          </Button>
          <Button type="button" variant="gold" size="sm" disabled={busy || recording || text.trim().length < 3} onClick={read}>
            {reading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanText className="h-3.5 w-3.5" />}
            Read it
          </Button>
          {recording && <span className="text-xs text-red-300">Listening. Tap Stop when you&apos;re done.</span>}
        </div>

        {rows && (
          <div className="space-y-3 border-t border-white/[0.06] pt-4">
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing in that text changes the stock.</p>
            ) : (
              <>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Check these, then apply. Counts are in packages.
                </div>
                <ul className="divide-y divide-white/[0.06]">
                  {rows.map((c) => {
                    const delta = c.after - c.before;
                    return (
                      <li key={c.itemId} className="py-3 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm text-ivory">{c.productName}</div>
                            <div className="text-[10px] text-muted-foreground">{c.sku}</div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Leave ${c.productName} as it is`}
                            onClick={() => setRows((prev) => prev?.filter((x) => x.itemId !== c.itemId) ?? null)}
                            className="p-1.5 -m-1 text-muted-foreground hover:text-red-300"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                          <span className="tabular-nums text-muted-foreground">{c.before} now</span>
                          <span className="text-muted-foreground">to</span>
                          <input
                            inputMode="numeric"
                            pattern="[0-9]*"
                            value={String(c.after)}
                            aria-label={`New count for ${c.productName}`}
                            onChange={(e) => {
                              const v = Number.parseInt(e.target.value.replace(/\D/g, ""), 10);
                              const after = Number.isFinite(v) ? Math.min(MAX_PACKAGES, v) : 0;
                              edit(c.itemId, { after, reason: safeReason(c.reason, after - c.before) });
                            }}
                            className="h-9 w-20 rounded-md border border-white/10 bg-ink-900 text-center text-base md:text-sm text-ivory tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-500/40"
                          />
                          <span
                            className={cn(
                              "tabular-nums font-medium",
                              delta > 0 ? "text-emerald-400" : delta < 0 ? "text-amber-300" : "text-muted-foreground",
                            )}
                          >
                            {delta === 0 ? "no change" : `${signed(delta)} (${signed(delta * c.unitsPerPackage)} cigars)`}
                          </span>
                          <select
                            value={c.reason}
                            aria-label={`Reason for ${c.productName}`}
                            onChange={(e) => edit(c.itemId, { reason: safeReason(e.target.value as Reason, delta) })}
                            className="h-9 rounded-md border border-white/10 bg-ink-900 px-2 text-base md:text-sm text-ivory"
                          >
                            {REASONS.filter((r) => delta === 0 || safeReason(r, delta) === r).map((r) => (
                              <option key={r} value={r}>
                                {REASON_LABEL[r]}
                              </option>
                            ))}
                          </select>
                        </div>
                        {c.quote && <p className="text-xs text-muted-foreground italic">From: &quot;{c.quote}&quot;</p>}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            {unclear.length > 0 && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/[0.06] p-3 space-y-1">
                <div className="text-xs font-medium text-amber-300">Not used. Nothing will change for these:</div>
                <ul className="text-xs text-ivory/85 space-y-1 list-disc pl-4">
                  {unclear.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {changed.length > 0 && (
                <Button type="button" variant="gold" size="sm" disabled={saving} onClick={apply}>
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  Apply {changed.length} change{changed.length === 1 ? "" : "s"}
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={saving}
                onClick={() => {
                  setRows(null);
                  setUnclear([]);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
