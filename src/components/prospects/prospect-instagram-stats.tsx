"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { fmtFollowers } from "@/components/influencers/stage-badge";
import { daysSincePost, type ProspectIgStats } from "@/lib/prospect-instagram";
import { refreshProspectInstagram } from "@/server/actions/icp-prescore";

function lastPostLabel(stats: ProspectIgStats): string | null {
  const d = daysSincePost(stats);
  if (d == null) return null;
  if (d === 0) return "posted today";
  if (d === 1) return "posted yesterday";
  return `last post ${d}d ago`;
}

/** Follower count, activity and engagement for a prospect's Instagram, straight from Meta. */
export function ProspectInstagramStats({
  prospectId,
  stats,
}: {
  prospectId: string;
  stats: ProspectIgStats | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function refresh() {
    startTransition(async () => {
      const r = await refreshProspectInstagram(prospectId);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`Instagram numbers updated — ${fmtFollowers(r.followers)} followers.`);
      router.refresh();
    });
  }

  const bits = stats
    ? [
        `${fmtFollowers(stats.followers)} followers`,
        stats.posts != null ? `${stats.posts.toLocaleString()} posts` : null,
        stats.engagementRate != null ? `${stats.engagementRate}% engagement` : null,
        lastPostLabel(stats),
      ].filter(Boolean)
    : [];
  const stale = stats ? (daysSincePost(stats) ?? 0) > 45 : false;

  return (
    <div className="flex items-center gap-2 pl-6 text-xs">
      <span className={stale ? "text-amber-300" : "text-muted-foreground"}>
        {stats ? bits.join(" · ") : "No Instagram numbers yet"}
      </span>
      <button
        type="button"
        onClick={refresh}
        disabled={pending}
        aria-label={stats ? "Refresh Instagram numbers" : "Get Instagram numbers"}
        className="text-ember-200 hover:text-ember-100 p-1.5 -m-1 shrink-0 disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}
