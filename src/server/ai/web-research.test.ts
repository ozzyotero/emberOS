import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/openai", () => ({ openai: () => ({}), MODELS: { scout: () => "s", lookup: () => "l" } }));

import { openAiProblem, webResearchError } from "./web-research";

describe("openAiProblem", () => {
  it("tells out-of-credits apart from a rate limit, though both are HTTP 429", () => {
    const credits = "429 You have no credits remaining. Add credits to continue using the API at https://platform.openai.com/settings/organization/billing/.";
    expect(openAiProblem(credits)).toMatch(/out of credits/);
    expect(openAiProblem("429 You exceeded your current quota, please check your plan")).toMatch(/out of credits/);
    expect(openAiProblem("429 Rate limit reached for requests")).toMatch(/rate limit/i);
  });
  it("names a missing key and ignores everything else", () => {
    expect(openAiProblem("OPENAI_API_KEY is not configured")).toMatch(/isn't configured/);
    expect(openAiProblem("socket hang up")).toBeNull();
  });
  it("is what webResearchError reports", () => {
    expect(webResearchError(new Error("429 You have no credits remaining."), "City search")).toMatch(/out of credits/);
    expect(webResearchError(new Error("socket hang up"), "City search")).toBe("City search failed: socket hang up");
  });
});
