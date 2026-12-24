import { describe, expect, it } from "vitest";
import {
  analyzePosts,
  daypartOf,
  engagementOf,
  fmtLift,
  hashtagsOf,
  localParts,
  type PostMetric,
} from "./post-performance";

let n = 0;
function post(over: Partial<PostMetric>): PostMetric {
  n++;
  return {
    id: `p${n}`,
    caption: "",
    format: "Photo",
    postedAt: "2026-12-01T15:00:00+0000",
    permalink: null,
    likes: 10,
    comments: 0,
    saves: 0,
    shares: 0,
    reach: 100,
    views: 0,
    ...over,
  };
}

describe("localParts", () => {
  it("reads weekday and hour in the audience's timezone, not UTC", () => {
    // 01:30 UTC Wednesday is 8:30pm Tuesday in New York (EST).
    expect(localParts("2026-12-02T01:30:00+0000")).toEqual({ weekday: "Tue", hour: 20 });
  });
  it("returns null for a bad timestamp", () => {
    expect(localParts("nope")).toBeNull();
  });
});

describe("daypartOf", () => {
  it("buckets hours, wrapping late night past midnight", () => {
    expect(daypartOf(5).key).toBe("morning");
    expect(daypartOf(11).key).toBe("midday");
    expect(daypartOf(14).key).toBe("afternoon");
    expect(daypartOf(21).key).toBe("evening");
    expect(daypartOf(22).key).toBe("late");
    expect(daypartOf(2).key).toBe("late");
  });
});

describe("hashtagsOf", () => {
  it("lowercases and de-duplicates", () => {
    expect(hashtagsOf("Good night #Cigars #cigars #DontSmokeAlone.")).toEqual(["#cigars", "#dontsmokealone"]);
  });
});

describe("analyzePosts", () => {
  it("handles no posts", () => {
    const a = analyzePosts([]);
    expect(a.postCount).toBe(0);
    expect(a.best).toEqual({ format: null, weekday: null, daypart: null });
    expect(a.overall.engagementRate).toBeNull();
  });

  it("counts saves and shares as engagement", () => {
    expect(engagementOf(post({ likes: 5, comments: 2, saves: 3, shares: 1 }))).toBe(11);
  });

  it("finds the format that beats the average, with lift", () => {
    const posts = [
      ...[40, 40, 40].map((likes) => post({ format: "Reel", likes })),
      ...[10, 10, 10].map((likes) => post({ format: "Photo", likes })),
    ];
    const a = analyzePosts(posts);
    expect(a.byFormat[0]).toMatchObject({ key: "Reel", label: "Reels", posts: 3, avgEngagement: 40, lift: 60 });
    expect(a.best.format?.key).toBe("Reel");
    expect(a.overall.avgEngagement).toBe(25);
    expect(a.overall.engagementRate).toBe(25);
  });

  it("does not crown a bucket with too few posts", () => {
    const posts = [
      post({ format: "Carousel", likes: 500 }),
      ...[10, 10, 10].map((likes) => post({ format: "Photo", likes })),
    ];
    const a = analyzePosts(posts);
    expect(a.byFormat[0]).toMatchObject({ key: "Carousel", reliable: false });
    // Photos are reliable but below average, so nothing is "best".
    expect(a.best.format).toBeNull();
  });

  it("does not crown a bucket that only edges the average", () => {
    const posts = [
      ...[21, 21, 21].map((likes) => post({ format: "Reel", likes })),
      ...[19, 19, 19].map((likes) => post({ format: "Photo", likes })),
    ];
    const a = analyzePosts(posts);
    expect(a.byFormat[0]).toMatchObject({ key: "Reel", lift: 5, reliable: true });
    expect(a.best.format).toBeNull();
  });

  it("groups by local weekday and time of day", () => {
    const posts = [
      // Tuesday evening in New York
      ...[30, 30, 30].map((likes) => post({ postedAt: "2026-12-02T01:30:00+0000", likes })),
      // Saturday morning in New York
      ...[10, 10, 10].map((likes) => post({ postedAt: "2026-12-05T14:00:00+0000", likes })),
    ];
    const a = analyzePosts(posts);
    expect(a.byWeekday.map((b) => b.key)).toEqual(["Tue", "Sat"]);
    expect(a.best.weekday?.label).toBe("Tuesday");
    expect(a.best.daypart?.key).toBe("evening");
  });

  it("ranks hashtags used at least three times", () => {
    const posts = [
      ...[50, 50, 50].map((likes) => post({ caption: "#lounge night", likes })),
      ...[10, 10, 10].map((likes) => post({ caption: "#cigars", likes })),
      post({ caption: "#once", likes: 999 }),
    ];
    const a = analyzePosts(posts);
    expect(a.hashtags.map((h) => h.tag)).toEqual(["#lounge", "#cigars"]);
  });

  it("returns top posts first and only lists weak posts with enough history", () => {
    const few = analyzePosts([post({ likes: 1 }), post({ likes: 9 })]);
    expect(few.topPosts[0]?.likes).toBe(9);
    expect(few.weakPosts).toEqual([]);

    const many = analyzePosts(Array.from({ length: 10 }, (_, i) => post({ likes: i })));
    expect(many.topPosts).toHaveLength(5);
    expect(many.weakPosts.map((p) => p.likes)).toEqual([0, 1, 2]);
  });

  it("computes posting cadence across the window", () => {
    const posts = [
      post({ postedAt: "2026-12-01T15:00:00+0000" }),
      post({ postedAt: "2026-12-08T15:00:00+0000" }),
      post({ postedAt: "2026-12-15T15:00:00+0000" }),
    ];
    expect(analyzePosts(posts).postsPerWeek).toBe(1.5);
  });
});

describe("fmtLift", () => {
  it("formats signed percentages", () => {
    expect(fmtLift(35)).toBe("+35%");
    expect(fmtLift(-12)).toBe("−12%");
    expect(fmtLift(0)).toBe("avg");
  });
});
