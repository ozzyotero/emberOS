"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Camera, Copy, Lightbulb, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { setStudioHandoff } from "@/lib/handoff";
import { refreshPostPerformance, suggestPosts } from "@/server/actions/post-ideas";
import type { PostIdea } from "@/server/ai/post-ideas";

const STORE_KEY = "emberos.postIdeas";

const STUDIO_TYPE: Record<PostIdea["format"], string> = {
  Reel: "video_hook",
  Carousel: "carousel",
  Photo: "caption",
};

export function PostIdeasClient({ postCount }: { postCount: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [focus, setFocus] = useState("");
  const [ideas, setIdeas] = useState<PostIdea[]>([]);

  // Ideas cost an AI call — keep the last batch through reloads and trips to the Studio.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORE_KEY);
      if (raw) setIdeas(JSON.parse(raw) as PostIdea[]);
    } catch {
      // ignore
    }
  }, []);

  function suggest(e?: React.FormEvent) {
    e?.preventDefault();
    startTransition(async () => {
      const r = await suggestPosts(focus || null);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setIdeas(r.ideas);
      try {
        sessionStorage.setItem(STORE_KEY, JSON.stringify(r.ideas));
      } catch {
        // ignore
      }
      toast.success(`${r.ideas.length} ideas, based on your last ${postCount} posts.`);
    });
  }

  async function copy(idea: PostIdea) {
    try {
      await navigator.clipboard.writeText(`${idea.caption}\n\n${idea.hashtags.join(" ")}`.trim());
      toast.success("Caption copied.");
    } catch {
      toast.error("Couldn't copy — select the text instead.");
    }
  }

  function openInStudio(idea: PostIdea) {
    setStudioHandoff({
      inspiration: idea.caption,
      sourceLabel: `Post idea · ${idea.title}`,
      suggestedType: STUDIO_TYPE[idea.format],
      topic: `${idea.title} — an Instagram ${idea.format.toLowerCase()}.\n\nOpening line: ${idea.hook}\nWhat we're showing: ${idea.visual}\n\nDraft to improve on:\n${idea.caption}`,
    });
    router.push("/studio");
  }

  return (
    <Card className="border-ember-500/25">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-ember-300" /> What to post next
        </CardTitle>
        <CardDescription>
          Ideas written from the numbers below — each one says which result it&apos;s built on.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <form onSubmit={suggest} className="flex flex-col sm:flex-row gap-2">
          <Input
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="Optional: anything to focus on this week (an event, a new blend, a lounge visit)"
            maxLength={400}
            className="flex-1"
          />
          <Button type="submit" variant="gold" disabled={pending}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {ideas.length > 0 ? "New ideas" : "Suggest posts"}
          </Button>
        </form>

        {pending && ideas.length === 0 && (
          <p className="text-xs text-muted-foreground">Reading your posts and writing ideas — about 20 seconds.</p>
        )}

        {ideas.length > 0 && (
          <ul className="space-y-4">
            {ideas.map((idea, i) => (
              <li key={`${idea.title}-${i}`} className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <h3 className="text-sm font-medium text-ivory">{idea.title}</h3>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="gold" className="text-[10px]">{idea.format}</Badge>
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <CalendarClock className="h-3 w-3" /> {idea.when}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-ember-200">{idea.why}</p>

                <div className="space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Opening line</div>
                  <p className="text-sm text-ivory">{idea.hook}</p>
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <Camera className="h-3 w-3" /> What to shoot
                  </div>
                  <p className="text-xs text-ivory/80">{idea.visual}</p>
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Caption</div>
                  <p className="text-sm text-ivory/90 whitespace-pre-line">{idea.caption}</p>
                  {idea.hashtags.length > 0 && (
                    <p className="text-xs text-muted-foreground break-words">{idea.hashtags.join(" ")}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button variant="outline" size="sm" onClick={() => void copy(idea)}>
                    <Copy className="h-3 w-3" /> Copy caption
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => openInStudio(idea)}>
                    <Sparkles className="h-3 w-3 text-ember-300" /> Refine in Studio
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function RefreshPerformanceButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const r = await refreshPostPerformance();
          if (!r.ok) {
            toast.error(r.error);
            return;
          }
          toast.success("Pulled fresh numbers from Instagram.");
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
      Refresh
    </Button>
  );
}

export function RiffButton({ caption, label }: { caption: string; label: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label="Write something like this in the Studio"
      className="text-ember-200 hover:text-ember-100 p-1.5 -m-1 shrink-0"
      onClick={() => {
        setStudioHandoff({ inspiration: caption, sourceLabel: label, suggestedType: "caption" });
        router.push("/studio");
      }}
    >
      <Sparkles className="h-4 w-4" />
    </button>
  );
}
