"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { requireUser } from "@/server/auth";
import { audit } from "@/server/audit";
import { analyzePosts, MIN_BUCKET_POSTS } from "@/lib/post-performance";
import { generatePostIdeas, type PostIdea } from "@/server/ai/post-ideas";
import { OWN_POSTS_TAG, loadOwnPosts } from "@/server/social/own-posts";

export type PostIdeasResult = { ok: true; ideas: PostIdea[] } | { ok: false; error: string };

/** Ideas for what to post next, grounded in our own Instagram performance. */
export async function suggestPosts(focus?: string | null): Promise<PostIdeasResult> {
  const user = await requireUser();
  const posts = await loadOwnPosts();
  if (!posts.ok) return posts;
  if (posts.posts.length < MIN_BUCKET_POSTS) {
    return { ok: false, error: "Not enough posts yet to see a pattern — publish a few more first." };
  }
  const r = await generatePostIdeas(analyzePosts(posts.posts), { focus });
  if (r.ok) {
    await audit("social.post_ideas", { actorId: user.id, diff: { ideas: r.ideas.length, posts: posts.posts.length } });
  }
  return r;
}

/** Drop the hourly cache and pull fresh numbers from Instagram. */
export async function refreshPostPerformance(): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireUser();
  revalidateTag(OWN_POSTS_TAG);
  revalidatePath("/post-ideas");
  return { ok: true };
}
