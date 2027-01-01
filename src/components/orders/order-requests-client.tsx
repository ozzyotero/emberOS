"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Download, Loader2, RotateCcw, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { orderFormPath, subscribersCsv } from "@/lib/order-form";
import { setOrderRequestHandled, unsubscribeNewsletter } from "@/server/actions/order-form";

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("Couldn't copy.");
  }
}

/** The order form link that isn't tied to any one account. */
export function CopyGeneralLinkButton() {
  return (
    <Button
      variant="gold"
      size="sm"
      onClick={() => copy(`${window.location.origin}${orderFormPath()}`, "Order form link copied.")}
    >
      <Copy className="h-3.5 w-3.5" /> Copy order form link
    </Button>
  );
}

export function HandledButton({ id, handled }: { id: string; handled: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const r = await setOrderRequestHandled(id, !handled);
          if (!r.ok) {
            toast.error(r.error);
            return;
          }
          toast.success(handled ? "Moved back to new." : "Marked as handled.");
          router.refresh();
        })
      }
    >
      {pending ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : handled ? (
        <RotateCcw className="h-3.5 w-3.5" />
      ) : (
        <Check className="h-3.5 w-3.5" />
      )}
      {handled ? "Reopen" : "Mark handled"}
    </Button>
  );
}

export type SubscriberRow = {
  id: string;
  email: string;
  name: string | null;
  businessName: string | null;
  state: string | null;
  consentAt: string;
};

export function SubscriberActions({ rows }: { rows: SubscriberRow[] }) {
  function download() {
    const blob = new Blob([subscribersCsv(rows)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `newsletter-subscribers-${new Date().toLocaleDateString("en-CA")}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={rows.length === 0}
        onClick={() => copy(rows.map((r) => r.email).join(", "), `${rows.length} email${rows.length === 1 ? "" : "s"} copied.`)}
      >
        <Copy className="h-3.5 w-3.5" /> Copy emails
      </Button>
      <Button variant="outline" size="sm" disabled={rows.length === 0} onClick={download}>
        <Download className="h-3.5 w-3.5" /> Download list
      </Button>
    </div>
  );
}

export function UnsubscribeButton({ id, email }: { id: string; email: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={`Take ${email} off the newsletter`}
      className="p-1.5 -m-1 text-muted-foreground hover:text-red-300 disabled:opacity-50"
      onClick={() => {
        if (!confirm(`Take ${email} off the newsletter list? They won't be in the next export.`)) return;
        startTransition(async () => {
          const r = await unsubscribeNewsletter(id);
          if (!r.ok) {
            toast.error(r.error);
            return;
          }
          toast.success("Taken off the list.");
          router.refresh();
        });
      }}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserMinus className="h-4 w-4" />}
    </button>
  );
}
