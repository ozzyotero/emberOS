import { describe, expect, it } from "vitest";
import { buildFunnel, icpBucketOf, sourceOf, stageIndex, stepsReached, type FunnelProspect } from "./funnel";

const p = (o: Partial<FunnelProspect> = {}): FunnelProspect => ({
  stage: "LEAD",
  tags: [],
  state: "FL",
  icpScore: null,
  contacted: false,
  sampleCount: 0,
  saleCount: 0,
  revenue: 0,
  ...o,
});

describe("stageIndex", () => {
  it("orders the pipeline and treats LOST as unknown", () => {
    expect(stageIndex("LEAD")).toBe(0);
    expect(stageIndex("FIRST_ORDER")).toBeGreaterThan(stageIndex("SAMPLES_DELIVERED"));
    expect(stageIndex("LOST")).toBe(-1);
  });
});

describe("stepsReached", () => {
  it("a fresh lead has only been found", () => {
    expect(stepsReached(p())).toEqual({ found: true, contacted: false, sampled: false, ordered: false, reordered: false });
  });

  it("infers progress from the stage", () => {
    expect(stepsReached(p({ stage: "MEETING_SCHEDULED" })).contacted).toBe(true);
    expect(stepsReached(p({ stage: "SAMPLES_DELIVERED" }))).toMatchObject({ contacted: true, sampled: true, ordered: false });
    expect(stepsReached(p({ stage: "VIP_CUSTOMER" }))).toMatchObject({ ordered: true, reordered: true });
  });

  it("does not assume an account that ordered was ever sampled", () => {
    expect(stepsReached(p({ stage: "FIRST_ORDER" }))).toMatchObject({ contacted: true, sampled: false, ordered: true, reordered: false });
  });

  it("keeps credit for a lost prospect from the evidence", () => {
    expect(stepsReached(p({ stage: "LOST" }))).toMatchObject({ contacted: false, sampled: false });
    expect(stepsReached(p({ stage: "LOST", sampleCount: 1 }))).toMatchObject({ contacted: true, sampled: true, ordered: false });
  });

  it("counts invoices over the stage", () => {
    expect(stepsReached(p({ stage: "CONTACTED", saleCount: 1 }))).toMatchObject({ ordered: true, reordered: false });
    expect(stepsReached(p({ stage: "CONTACTED", saleCount: 3 }))).toMatchObject({ ordered: true, reordered: true });
  });
});

describe("sourceOf / icpBucketOf", () => {
  it("reads the source from tags", () => {
    expect(sourceOf(["ai-scout"])).toBe("AI scout");
    expect(sourceOf(["Instagram-Mention"])).toBe("Instagram");
    expect(sourceOf(["screenshot", "vip"])).toBe("Screenshot scan");
    expect(sourceOf([])).toBe("Manual / import");
  });

  it("buckets ICP scores, with unscored separate", () => {
    expect(icpBucketOf(null)).toBe("Not scored");
    expect(icpBucketOf(95)).toContain("Excellent Fit");
    expect(icpBucketOf(95)).not.toBe(icpBucketOf(10));
  });
});

describe("buildFunnel", () => {
  const data = [
    p({ tags: ["ai-scout"], state: "FL", stage: "LEAD" }),
    p({ tags: ["ai-scout"], state: "fl", stage: "CONTACTED", contacted: true }),
    p({ tags: ["ai-scout"], state: "FL", stage: "SAMPLES_DELIVERED", sampleCount: 1 }),
    p({ tags: ["ai-scout"], state: "TX", stage: "FIRST_ORDER", sampleCount: 1, saleCount: 1, revenue: 325 }),
    p({ tags: [], state: null, stage: "ACTIVE_CUSTOMER", saleCount: 4, revenue: 1900, icpScore: 92 }),
  ];
  const r = buildFunnel(data);

  it("totals each step", () => {
    expect(r.totals).toEqual({ found: 5, contacted: 4, sampled: 2, ordered: 2, reordered: 1, revenue: 2225 });
  });

  it("breaks down by source with an order rate", () => {
    const ai = r.bySource.find((x) => x.label === "AI scout")!;
    expect(ai).toMatchObject({ found: 4, contacted: 3, sampled: 2, ordered: 1, reordered: 0, revenue: 325 });
    expect(ai.orderRate).toBe(0.25);
    expect(r.bySource[0]!.label).toBe("AI scout"); // busiest first
    expect(r.bySource.find((x) => x.label === "Manual / import")!.orderRate).toBe(1);
  });

  it("merges state spellings and names the missing ones", () => {
    expect(r.byState.find((x) => x.label === "FL")!.found).toBe(3);
    expect(r.byState.find((x) => x.label === "No state")!.found).toBe(1);
  });

  it("folds the long tail of states into Other", () => {
    const many = Array.from({ length: 12 }, (_, i) => p({ state: `S${i}` })).concat([p({ state: "FL" }), p({ state: "FL" })]);
    const rows = buildFunnel(many, 3).byState;
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ label: "FL", found: 2 });
    expect(rows[3]).toMatchObject({ label: "Other", found: 10 });
  });

  it("lists ICP tiers best-first with unscored last", () => {
    expect(r.byIcp[0]!.label).toContain("Excellent Fit");
    expect(r.byIcp[r.byIcp.length - 1]!.label).toBe("Not scored");
  });

  it("handles no prospects", () => {
    expect(buildFunnel([]).totals.found).toBe(0);
    expect(buildFunnel([]).bySource).toEqual([]);
  });
});
