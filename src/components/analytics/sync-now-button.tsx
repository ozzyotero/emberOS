"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { syncAnalyticsNow } from "@/server/actions/import-analytics";

/** Header action: pull Meta / GA4 / Search Console through their APIs now. */
export function SyncNowButton({ configured }: { configured: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={!configured || pending}
      title={configured ? "Pull the latest numbers from every connected source" : "No API source connected yet — see How to upload"}
      onClick={() =>
        start(async () => {
          const r = await syncAnalyticsNow();
          if (!r.ok) {
            toast.error(r.error, { duration: 8000 });
            return;
          }
          if (r.failed.length > 0) {
            toast.warning(`${r.stored} report${r.stored === 1 ? "" : "s"} synced; ${r.failed.map((f) => `${f.reportType}: ${f.error}`).join(" · ")}`, {
              duration: 12000,
            });
          } else {
            toast.success(`${r.stored} report${r.stored === 1 ? "" : "s"} synced.`);
          }
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Sync now
    </Button>
  );
}
