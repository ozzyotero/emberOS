import { describe, expect, it } from "vitest";
import { IG_STATS_KEY, daysSincePost, readIgStats, withIgStats, type ProspectIgStats } from "./prospect-instagram";

const stats: ProspectIgStats = {
  handle: "thelounge",
  followers: 5200,
  posts: 340,
  engagementRate: 2.1,
  avgLikes: 104,
  lastPostAt: "2026-12-20T15:00:00+0000",
  fetchedAt: "2026-12-24T12:00:00.000Z",
};

describe("prospect instagram stats", () => {
  it("round-trips through the enrichment JSON without losing other keys", () => {
    const merged = withIgStats({ recognized: true, website: "https://x.test" }, stats);
    expect(merged.website).toBe("https://x.test");
    expect(readIgStats(merged)).toEqual(stats);
  });

  it("starts from nothing and tolerates junk", () => {
    expect(readIgStats(withIgStats(null, stats))).toEqual(stats);
    expect(readIgStats(null)).toBeNull();
    expect(readIgStats({ [IG_STATS_KEY]: { handle: 3 } })).toBeNull();
    expect(readIgStats({ [IG_STATS_KEY]: { handle: "a", fetchedAt: "t", followers: "many" } })?.followers).toBeNull();
  });

  it("counts days since the last post", () => {
    expect(daysSincePost(stats, new Date("2026-12-24T16:00:00Z"))).toBe(4);
    expect(daysSincePost({ ...stats, lastPostAt: null })).toBeNull();
  });
});
