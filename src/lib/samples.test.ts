import { describe, expect, it } from "vitest";
import { addDaysYmd, isFollowUpOverdue, summarizeSamples, type SampleLike } from "./samples";

const day = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`);
const NOW = new Date("2026-12-24T18:30:00.000Z");

describe("addDaysYmd", () => {
  it("adds days across month and year ends", () => {
    expect(addDaysYmd("2026-12-24", 7)).toBe("2026-12-31");
    expect(addDaysYmd("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDaysYmd("2027-02-25", 7)).toBe("2027-03-04");
    expect(addDaysYmd("not a date", 7)).toBe("");
  });
});

describe("isFollowUpOverdue", () => {
  it("is overdue only when pending and the follow-up day has passed", () => {
    expect(isFollowUpOverdue({ outcome: "PENDING", followUpAt: day("2026-12-23") }, NOW)).toBe(true);
    // Due today is not overdue, whatever the time of day
    expect(isFollowUpOverdue({ outcome: "PENDING", followUpAt: day("2026-12-24") }, NOW)).toBe(false);
    expect(isFollowUpOverdue({ outcome: "PENDING", followUpAt: null }, NOW)).toBe(false);
    expect(isFollowUpOverdue({ outcome: "ORDERED", followUpAt: day("2026-12-01") }, NOW)).toBe(false);
  });
});

describe("summarizeSamples", () => {
  const s = (o: Partial<SampleLike>): SampleLike => ({ outcome: "PENDING", followUpAt: null, cigarCount: 5, costUsd: null, ...o });

  it("counts outcomes and computes the order rate over decided samples only", () => {
    const r = summarizeSamples(
      [
        s({ outcome: "ORDERED", costUsd: 30 }),
        s({ outcome: "DECLINED", costUsd: 30 }),
        s({ outcome: "NO_REPLY", cigarCount: 3 }),
        s({ outcome: "ORDERED", costUsd: 20 }),
        s({ followUpAt: day("2026-12-20") }),
        s({ followUpAt: day("2026-12-30") }),
      ],
      NOW,
    );
    expect(r).toMatchObject({ total: 6, cigars: 28, awaiting: 2, overdue: 1, ordered: 2, declined: 1, noReply: 1, costUsd: 80 });
    expect(r.orderRate).toBe(0.5);
    expect(r.costPerOrder).toBe(40);
  });

  it("leaves rates empty until there is something to divide by", () => {
    expect(summarizeSamples([], NOW)).toMatchObject({ total: 0, orderRate: null, costPerOrder: null });
    const pendingOnly = summarizeSamples([s({ costUsd: 25 })], NOW);
    expect(pendingOnly.orderRate).toBeNull();
    expect(pendingOnly.costPerOrder).toBeNull();
    // An order with no recorded cost has no cost-per-order
    expect(summarizeSamples([s({ outcome: "ORDERED" })], NOW).costPerOrder).toBeNull();
  });
});
