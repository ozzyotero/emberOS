"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DOCUMENT_KINDS, documentLabel, sizeText } from "@/lib/retailer-documents";
import { openRetailerDocument, removeRetailerDocument } from "@/server/actions/retailer-documents";

export type DocumentRow = { id: string; kind: string; fileName: string; byteSize: number; createdAt: string };

/** Staff view of a retailer's license and resale certificate. Files open through a one-minute link. */
export function RetailerDocuments({ docs, canRemove }: { docs: DocumentRow[]; canRemove: boolean }) {
  const router = useRouter();
  const [opening, setOpening] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const missing = DOCUMENT_KINDS.filter((k) => !docs.some((d) => d.kind === k.key));

  async function open(id: string) {
    // Opened before the wait so phones don't block it as a pop-up.
    const tab = window.open("", "_blank");
    setOpening(id);
    try {
      const r = await openRetailerDocument(id);
      if (!r.ok) {
        tab?.close();
        toast.error(r.error);
        return;
      }
      if (tab) tab.location.href = r.url;
      else window.location.href = r.url;
    } finally {
      setOpening(null);
    }
  }

  function remove(d: DocumentRow) {
    if (!confirm(`Delete this ${documentLabel(d.kind).toLowerCase()} for good? The order form will ask them to upload it again.`)) return;
    startTransition(async () => {
      const r = await removeRetailerDocument(d.id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Document deleted.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-1.5">
      {docs.map((d) => (
        <div key={d.id} className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => open(d.id)}
            disabled={opening !== null}
            className="flex min-w-0 items-center gap-2 text-left text-xs text-ember-200 hover:underline disabled:opacity-60"
          >
            {opening === d.id ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : <FileText className="h-3.5 w-3.5 shrink-0" />}
            <span className="min-w-0">
              <span className="block">{documentLabel(d.kind)}</span>
              <span className="block text-[10px] text-muted-foreground break-all">
                {d.fileName} · {sizeText(d.byteSize)} ·{" "}
                {new Date(d.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
              </span>
            </span>
          </button>
          {canRemove && (
            <button
              type="button"
              onClick={() => remove(d)}
              disabled={pending}
              aria-label={`Delete ${documentLabel(d.kind).toLowerCase()} ${d.fileName}`}
              className="p-1.5 -m-1 shrink-0 text-muted-foreground hover:text-red-300 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ))}
      {missing.length > 0 && (
        <p className="text-xs text-amber-300">Not on file: {missing.map((m) => m.label.toLowerCase()).join(", ")}.</p>
      )}
    </div>
  );
}
