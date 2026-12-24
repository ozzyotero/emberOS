import "server-only";
import { z } from "zod";
import { openai, MODELS } from "@/lib/openai";
import { brandVoiceSystemPrompt } from "./brand-voice";
import { engagementOf, fmtLift, type Bucket, type PostAnalysis, type PostMetric } from "@/lib/post-performance";

/**
 * Post ideas grounded in what our own Instagram audience responded to.
 * The numbers are computed in src/lib/post-performance.ts; the model only
 * reads them and writes — it never invents metrics.
 */

const IdeaSchema = z.object({
  title: z.string().min(1),
  format: z.enum(["Reel", "Carousel", "Photo"]),
  when: z.string().min(1),
  hook: z.string().min(1),
  visual: z.string().min(1),
  caption: z.string().min(1),
  hashtags: z.array(z.string()).default([]),
  why: z.string().min(1),
});
const IdeasSchema = z.object({ ideas: z.array(IdeaSchema).min(1) });

export type PostIdea = z.infer<typeof IdeaSchema>;

const bucketLine = (b: Bucket) =>
  `- ${b.label}: ${b.posts} posts, avg ${b.avgEngagement} interactions (${fmtLift(b.lift)} vs account avg), avg reach ${b.avgReach}${b.reliable ? "" : " — too few posts to trust"}`;

const postLine = (p: PostMetric) =>
  `- [${p.format}, ${p.postedAt.slice(0, 10)}] ${engagementOf(p)} interactions, reach ${p.reach}, ${p.saves} saves, ${p.shares} shares — "${p.caption.replace(/\s+/g, " ").slice(0, 260)}"`;

/** The evidence block sent to the model. Exported so it can be inspected in tests. */
export function ideasBrief(a: PostAnalysis, today: Date): string {
  return [
    `Today: ${today.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}`,
    `Posts analyzed: ${a.postCount} (${a.windowStart?.slice(0, 10)} → ${a.windowEnd?.slice(0, 10)}), about ${a.postsPerWeek} per week`,
    `Account average: ${a.overall.avgEngagement} interactions and ${a.overall.avgReach} reach per post` +
      (a.overall.engagementRate != null ? `, ${a.overall.engagementRate}% engagement rate` : ""),
    "",
    "BY FORMAT:",
    ...a.byFormat.map(bucketLine),
    "",
    "BY DAY (US Eastern):",
    ...a.byWeekday.map(bucketLine),
    "",
    "BY TIME OF DAY (US Eastern):",
    ...a.byDaypart.map(bucketLine),
    "",
    "HASHTAGS USED 3+ TIMES:",
    ...(a.hashtags.length
      ? a.hashtags.map((h) => `- ${h.tag}: ${h.posts} posts, avg ${h.avgEngagement} interactions (${fmtLift(h.lift)})`)
      : ["- none"]),
    "",
    "TOP POSTS:",
    ...a.topPosts.map(postLine),
    "",
    "WEAKEST POSTS:",
    ...(a.weakPosts.length ? a.weakPosts.map(postLine) : ["- not enough history"]),
  ].join("\n");
}

export async function generatePostIdeas(
  a: PostAnalysis,
  opts: { count?: number; focus?: string | null; today?: Date } = {},
): Promise<{ ok: true; ideas: PostIdea[] } | { ok: false; error: string }> {
  const count = Math.min(Math.max(opts.count ?? 5, 1), 8);
  try {
    const response = await openai().chat.completions.create({
      model: MODELS.primary(),
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: brandVoiceSystemPrompt(
            "You are planning Instagram posts for Heaven's Leaf using the account's own performance data. Captions you write must follow every rule above.",
          ),
        },
        {
          role: "system",
          content: `Suggest ${count} Instagram posts to publish next.

Rules:
- Ground every idea in the data. "why" must cite a specific number or post from the data (e.g. "Reels average +38% interactions" or "the Dec 12 lounge photo reached 706"). Never invent a number.
- Lean into what works (formats, days, times, themes of the top posts) and away from what the weakest posts did. Ignore buckets marked "too few posts to trust" when choosing day/time/format.
- Don't repeat a top post — take what made it work and do something new with it.
- Vary the ideas: different themes, not ${count} versions of one post.
- "when": a day and time window in US Eastern, taken from the best-performing day/time data.
- "hook": the first line someone sees. "visual": what to shoot, concretely, for someone holding a phone.
- "caption": ready to post, in the brand voice, 2–6 short lines. No hashtags inside the caption.
- "hashtags": 4–8, lowercase with the #, favoring ones that beat the account average.
- Tobacco content: no health claims, nothing aimed at minors, no hard-sell or discounts.

Return STRICT JSON: {"ideas":[{"title":"","format":"Reel|Carousel|Photo","when":"","hook":"","visual":"","caption":"","hashtags":[""],"why":""}]}`,
        },
        {
          role: "user",
          content:
            (opts.focus?.trim() ? `What I want to focus on this week: ${opts.focus.trim().slice(0, 400)}\n\n` : "") +
            `PERFORMANCE DATA\n\n${ideasBrief(a, opts.today ?? new Date())}`,
        },
      ],
    }, { timeout: 50_000, maxRetries: 0 });
    const text = response.choices[0]?.message?.content ?? "";
    const parsed = IdeasSchema.safeParse(JSON.parse(text));
    if (!parsed.success) return { ok: false, error: "The AI returned ideas in an unexpected shape — try again." };
    return {
      ok: true,
      ideas: parsed.data.ideas.slice(0, count).map((i) => ({
        ...i,
        hashtags: [...new Set(i.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`).toLowerCase()))].slice(0, 8),
      })),
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/api key/i.test(msg)) return { ok: false, error: "OpenAI isn't configured — add OPENAI_API_KEY." };
    if (/timed? ?out/i.test(msg)) return { ok: false, error: "The AI took too long to answer — try again." };
    if (/rate limit|429/i.test(msg)) return { ok: false, error: "OpenAI rate limit hit — try again in a minute." };
    return { ok: false, error: `Couldn't generate ideas: ${msg.slice(0, 160)}` };
  }
}
