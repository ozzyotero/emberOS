import { describe, expect, it } from "vitest";
import {
  ICP_AI_KEY,
  ICP_CRITERIA,
  answersFromEstimate,
  cleanIcpAnswers,
  computeIcpScore,
  icpAiMeta,
} from "./icp";

describe("answersFromEstimate", () => {
  it("keeps legal answers and drops nulls and illegal values", () => {
    const { answers, evidence } = answersFromEstimate(
      {
        premiumFocus: true,
        hasLounge: null,
        walkInTraffic: "Huge", // not one of the three levels
        boutiqueBrands: "Several",
        socialPresence: 4,
        ownerApproachable: 9, // out of range
        madeUp: true,
      },
      { premiumFocus: "  Site lists Padrón and Fuente.  ", hasLounge: "ignored", socialPresence: "" },
    );
    expect(answers).toEqual({ premiumFocus: true, boutiqueBrands: "Several", socialPresence: 4 });
    expect(evidence).toEqual({ premiumFocus: "Site lists Padrón and Fuente." });
  });

  it("scores only what was answered", () => {
    const { answers } = answersFromEstimate({ premiumFocus: true, hasLounge: true });
    expect(computeIcpScore(answers)).toEqual({ score: 35, answered: 2, total: ICP_CRITERIA.length });
  });
});

describe("icpAiMeta", () => {
  it("reads the marker and tolerates junk", () => {
    expect(icpAiMeta(null)).toBeNull();
    expect(icpAiMeta({ premiumFocus: true })).toBeNull();
    expect(icpAiMeta({ [ICP_AI_KEY]: "x" })).toBeNull();
    expect(
      icpAiMeta({
        premiumFocus: true,
        [ICP_AI_KEY]: { at: "2026-12-24T00:00:00.000Z", keys: ["premiumFocus", 3], evidence: { premiumFocus: "site", x: 1 }, summary: "" },
      }),
    ).toEqual({
      at: "2026-12-24T00:00:00.000Z",
      recognized: true,
      keys: ["premiumFocus"],
      evidence: { premiumFocus: "site" },
      summary: null,
    });
  });

  it("carries the not-found flag", () => {
    expect(icpAiMeta({ [ICP_AI_KEY]: { at: "2026-12-24T00:00:00.000Z", recognized: false } })?.recognized).toBe(false);
  });
});

describe("cleanIcpAnswers", () => {
  it("strips the AI marker so score math and the form never see it", () => {
    const stored = { hasLounge: true, socialPresence: 3, [ICP_AI_KEY]: { at: "2026-12-24T00:00:00.000Z" }, bogus: 1 };
    expect(cleanIcpAnswers(stored)).toEqual({ hasLounge: true, socialPresence: 3 });
    expect(computeIcpScore(stored as never).answered).toBe(2);
  });
});
