"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { marginText, retailRange, type PriceList } from "@/lib/outreach/price-list";
import { savePriceList } from "@/server/actions/price-list";

type Row = { name: string; single: string; box: string };

const num = (s: string) => Number(s.replace(/[$,\s]/g, ""));

/** The one place wholesale prices are edited. Emails and AI drafts read from here. */
export function PriceListSettings({ initial, canEdit }: { initial: PriceList; canEdit: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState<Row[]>(
    initial.items.map((i) => ({ name: i.name, single: i.single.toFixed(2), box: i.box.toFixed(2) })),
  );
  const [boxSize, setBoxSize] = useState(String(initial.boxSize));
  const [retailLow, setRetailLow] = useState(String(initial.retailLow));
  const [retailHigh, setRetailHigh] = useState(String(initial.retailHigh));
  const [minimum, setMinimum] = useState(initial.minimumOrder == null ? "" : String(initial.minimumOrder));
  const [shippingNote, setShippingNote] = useState(initial.shippingNote);

  const draft: PriceList = {
    items: rows.map((r) => ({ name: r.name.trim(), single: num(r.single), box: num(r.box) })),
    boxSize: Number(boxSize),
    retailLow: num(retailLow),
    retailHigh: num(retailHigh),
    minimumOrder: minimum.trim() ? num(minimum) : null,
    shippingNote: shippingNote.trim(),
  };
  const valid =
    draft.items.length > 0 &&
    draft.items.every((i) => i.name && i.single > 0 && i.box > 0) &&
    draft.retailLow > 0 &&
    draft.retailHigh >= draft.retailLow &&
    Number.isInteger(draft.boxSize) &&
    draft.boxSize > 0 &&
    (draft.minimumOrder == null || draft.minimumOrder > 0);

  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  function save() {
    startTransition(async () => {
      const r = await savePriceList(draft);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Price list saved. New emails and drafts use it from now on.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="hidden sm:grid grid-cols-[1fr_7rem_7rem_2rem] gap-2 text-[10px] uppercase tracking-wider text-muted-foreground">
          <span>Cigar</span>
          <span>Single</span>
          <span>Box</span>
          <span />
        </div>
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_5.5rem_5.5rem_2rem] sm:grid-cols-[1fr_7rem_7rem_2rem] gap-2 items-center">
            <Input
              aria-label="Cigar name"
              value={r.name}
              maxLength={60}
              disabled={!canEdit}
              onChange={(e) => setRow(i, { name: e.target.value })}
            />
            <Input
              aria-label={`${r.name || "Cigar"} single price`}
              inputMode="decimal"
              value={r.single}
              disabled={!canEdit}
              className="tabular-nums"
              onChange={(e) => setRow(i, { single: e.target.value })}
            />
            <Input
              aria-label={`${r.name || "Cigar"} box price`}
              inputMode="decimal"
              value={r.box}
              disabled={!canEdit}
              className="tabular-nums"
              onChange={(e) => setRow(i, { box: e.target.value })}
            />
            <button
              type="button"
              aria-label={`Remove ${r.name || "this cigar"}`}
              disabled={!canEdit || rows.length === 1}
              onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
              className="p-1.5 text-muted-foreground hover:text-red-300 disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        {canEdit && rows.length < 12 && (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground -ml-2"
            onClick={() => setRows((rs) => [...rs, { name: "", single: "", box: "" }])}
          >
            <Plus className="h-3.5 w-3.5" /> Add a cigar
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Field id="pl-box" label="Cigars per box">
          <Input id="pl-box" type="number" min={1} value={boxSize} disabled={!canEdit} onChange={(e) => setBoxSize(e.target.value)} />
        </Field>
        <Field id="pl-low" label="Suggested retail, from">
          <Input id="pl-low" inputMode="decimal" value={retailLow} disabled={!canEdit} className="tabular-nums" onChange={(e) => setRetailLow(e.target.value)} />
        </Field>
        <Field id="pl-high" label="Suggested retail, to">
          <Input id="pl-high" inputMode="decimal" value={retailHigh} disabled={!canEdit} className="tabular-nums" onChange={(e) => setRetailHigh(e.target.value)} />
        </Field>
        <Field id="pl-min" label="Minimum order ($)">
          <Input id="pl-min" inputMode="decimal" value={minimum} disabled={!canEdit} placeholder="None" className="tabular-nums" onChange={(e) => setMinimum(e.target.value)} />
        </Field>
      </div>

      <Field id="pl-ship" label="Shipping line">
        <Input id="pl-ship" value={shippingNote} maxLength={160} disabled={!canEdit} onChange={(e) => setShippingNote(e.target.value)} />
      </Field>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs text-muted-foreground">
          {valid
            ? `Emails will say: suggested retail ${retailRange(draft)} per cigar, ${marginText(draft)} gross margin. Leave the minimum blank for "No minimum order required."`
            : "Fill in every name and price to see the margin."}
        </p>
        {canEdit ? (
          <Button variant="gold" size="sm" disabled={pending || !valid} onClick={save}>
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save price list
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">Only an admin can change prices.</span>
        )}
      </div>
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}
