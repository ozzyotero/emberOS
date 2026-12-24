import Link from "next/link";
import { BarChart3, ExternalLink, Eye, Heart, Images, Lightbulb, Sparkles, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  PostIdeasClient,
  RefreshPerformanceButton,
  RiffButton,
} from "@/components/post-ideas/post-ideas-client";
import { requireUser } from "@/server/auth";
import { loadOwnPosts } from "@/server/social/own-posts";
import {
  BRAND_TIMEZONE,
  MIN_BUCKET_POSTS,
  analyzePosts,
  engagementOf,
  fmtLift,
  type Bucket,
  type PostMetric,
} from "@/lib/post-performance";
import { cn } from "@/lib/utils";

export const metadata = { title: "Post ideas" };
export const dynamic = "force-dynamic";
// The idea generator is one AI call over ~50 posts (~20s).
export const maxDuration = 60;

const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: BRAND_TIMEZONE });

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: BRAND_TIMEZONE });

export default async function PostIdeasPage() {
  await requireUser();
  const loaded = await loadOwnPosts();

  const header = (actions?: React.ReactNode) => (
    <PageHeader
      eyebrow="Content"
      title="Post ideas"
      description="What your Instagram audience actually responds to — and what to post next because of it."
    >
      <Button variant="outline" size="sm" asChild>
        <Link href="/studio">
          <Sparkles className="h-4 w-4" /> Studio
        </Link>
      </Button>
      {actions}
    </PageHeader>
  );

  if (!loaded.ok || loaded.posts.length === 0) {
    return (
      <div className="space-y-6">
        {header()}
        <Card>
          <CardContent className="py-14 text-center space-y-3">
            <Lightbulb className="h-8 w-8 mx-auto text-muted-foreground opacity-40" />
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              {loaded.ok
                ? "No Instagram posts found yet. Publish a few and come back — ideas are built from your own results."
                : `${loaded.error} Post ideas are built from your own Instagram results, so this page lights up once the account is connected (see docs/SOCIAL-SCOUTING.md).`}
            </p>
            <Button variant="outline" size="sm" asChild>
              <Link href="/studio">
                <Sparkles className="h-4 w-4" /> Studio
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const a = analyzePosts(loaded.posts);
  const bestFormat = a.best.format;

  return (
    <div className="space-y-6">
      {header(<RefreshPerformanceButton />)}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi
          icon={Images}
          label="Posts analyzed"
          value={String(a.postCount)}
          hint={
            a.windowStart && a.windowEnd
              ? `${fmtDay(a.windowStart)} – ${fmtDay(a.windowEnd)} · ${a.postsPerWeek}/week`
              : undefined
          }
        />
        <Kpi icon={Eye} label="Avg reach" value={a.overall.avgReach.toLocaleString()} hint="accounts per post" />
        <Kpi
          icon={Heart}
          label="Engagement rate"
          value={a.overall.engagementRate != null ? `${a.overall.engagementRate}%` : "—"}
          hint={`${a.overall.avgEngagement} interactions per post`}
        />
        <Kpi
          icon={TrendingUp}
          label="Best format"
          value={bestFormat ? bestFormat.label : "—"}
          hint={bestFormat ? `${fmtLift(bestFormat.lift)} interactions vs your average` : "no clear winner yet"}
          accent={bestFormat ? "text-emerald-300" : undefined}
        />
      </div>

      <PostIdeasClient postCount={a.postCount} />

      <div className="grid lg:grid-cols-2 gap-6">
        <BucketCard title="By format" buckets={a.byFormat} />
        <BucketCard title="By day" note="US Eastern" buckets={a.byWeekday} />
        <BucketCard title="By time of day" note="US Eastern" buckets={a.byDaypart} />
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Hashtags</CardTitle>
            <CardDescription>Used on {MIN_BUCKET_POSTS}+ posts, best first.</CardDescription>
          </CardHeader>
          <CardContent>
            {a.hashtags.length === 0 ? (
              <p className="text-xs text-muted-foreground">No hashtag has been used on enough posts to compare.</p>
            ) : (
              <ul className="divide-y divide-white/[0.04]">
                {a.hashtags.map((h) => (
                  <li key={h.tag} className="py-2 flex items-center gap-3 text-sm">
                    <span className="flex-1 min-w-0 truncate text-ivory">{h.tag}</span>
                    <span className="text-xs text-muted-foreground tabular-nums shrink-0">{h.posts} posts</span>
                    <Lift lift={h.lift} reliable />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <PostListCard
          title="Top posts"
          description="Most interactions — tap the spark to write something in the same spirit."
          posts={a.topPosts}
          riff
        />
        {a.weakPosts.length > 0 && (
          <PostListCard
            title="Weakest posts"
            description="Fewest interactions — worth knowing what to do less of."
            posts={a.weakPosts}
          />
        )}
      </div>

      <p className="text-[11px] text-muted-foreground">
        Numbers come straight from Instagram for your last {a.postCount} posts, refreshed hourly (last pulled{" "}
        {fmtDay(loaded.fetchedAt)} {fmtTime(loaded.fetchedAt)} ET). Interactions = likes + comments + saves + shares.
        {loaded.withoutInsights > 0 &&
          ` Instagram returned no reach for ${loaded.withoutInsights} post${loaded.withoutInsights === 1 ? "" : "s"}; those count likes and comments only.`}
      </p>
    </div>
  );
}

function Lift({ lift, reliable }: { lift: number; reliable: boolean }) {
  return (
    <span
      className={cn(
        "text-xs tabular-nums w-14 text-right shrink-0",
        !reliable ? "text-muted-foreground" : lift > 0 ? "text-emerald-300" : lift < 0 ? "text-amber-300" : "text-muted-foreground",
      )}
    >
      {fmtLift(lift)}
    </span>
  );
}

function BucketCard({ title, note, buckets }: { title: string; note?: string; buckets: Bucket[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-ember-300" /> {title}
        </CardTitle>
        <CardDescription>
          Interactions per post vs your average{note ? ` · ${note}` : ""}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-muted-foreground text-left">
              <th className="font-normal pb-2" />
              <th className="font-normal pb-2 text-right">Posts</th>
              <th className="font-normal pb-2 text-right hidden sm:table-cell">Avg reach</th>
              <th className="font-normal pb-2 text-right">Interactions</th>
              <th className="font-normal pb-2 text-right w-14">vs avg</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {buckets.map((b) => (
              <tr key={b.key}>
                <td className="py-2 text-ivory">
                  {b.label}
                  {!b.reliable && <span className="ml-1.5 text-[10px] text-muted-foreground">too few to judge</span>}
                </td>
                <td className="py-2 text-right tabular-nums text-muted-foreground">{b.posts}</td>
                <td className="py-2 text-right tabular-nums text-muted-foreground hidden sm:table-cell">
                  {b.avgReach.toLocaleString()}
                </td>
                <td className="py-2 text-right tabular-nums text-ivory">{b.avgEngagement}</td>
                <td className="py-2 text-right">
                  <Lift lift={b.lift} reliable={b.reliable} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

function PostListCard({
  title,
  description,
  posts,
  riff,
}: {
  title: string;
  description: string;
  posts: PostMetric[];
  riff?: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-white/[0.04]">
          {posts.map((p) => (
            <li key={p.id} className="py-2.5 flex items-start gap-3">
              <div className="flex-1 min-w-0 space-y-1">
                <p className="text-sm text-ivory/90 line-clamp-2">
                  {p.caption.split("\n")[0] || <span className="text-muted-foreground italic">no caption</span>}
                </p>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {p.format} · {fmtDay(p.postedAt)} · {engagementOf(p).toLocaleString()} interactions
                  {p.reach > 0 && ` · reach ${p.reach.toLocaleString()}`}
                  {p.saves > 0 && ` · ${p.saves} saves`}
                  {p.shares > 0 && ` · ${p.shares} shares`}
                </p>
              </div>
              {riff && p.caption && (
                <RiffButton
                  caption={p.caption}
                  label={`Top Instagram ${p.format.toLowerCase()} · ${engagementOf(p).toLocaleString()} interactions`}
                />
              )}
              {p.permalink && (
                <a
                  href={p.permalink}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Open post on Instagram"
                  className="text-muted-foreground hover:text-ember-200 p-1.5 -m-1 shrink-0"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  hint,
  accent,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  hint?: string;
  accent?: string;
}) {
  return (
    <Card>
      <CardContent className="p-5 space-y-2">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Icon className={cn("h-4 w-4", accent ?? "text-ember-300/80")} />
          <span className="text-[10px] uppercase tracking-wider">{label}</span>
        </div>
        <div className={cn("font-display text-3xl tracking-tight tabular-nums", accent ?? "text-ivory")}>{value}</div>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}
