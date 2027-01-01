import "server-only";
import { openai, MODELS } from "@/lib/openai";
import { parseModelJson } from "@/server/social/scout-parse";

/**
 * Live web research through OpenAI's Responses API: a reasoning model with
 * the `web_search` tool, answering in a strict JSON schema.
 *
 * Two tiers (override with OPENAI_MODEL_SCOUT / OPENAI_MODEL_LOOKUP):
 *  - "scout"  — open-ended discovery ("cigar lounges in Tampa"). Runs many
 *               searches; roughly 45–75s and $0.15–0.40 per call at medium effort.
 *  - "lookup" — one known business → its address / Instagram. ~5s, ~$0.03.
 */

export type JsonSchema = Record<string, unknown>;

export type WebResearchOptions = {
  system: string;
  user: string;
  schema: JsonSchema;
  /** Schema name sent to the API (letters, digits, underscores). */
  name: string;
  tier?: "scout" | "lookup";
  /** How hard the model thinks and how many searches it tends to run. */
  effort?: "low" | "medium" | "high";
  /** How much of each search result the model reads. */
  contextSize?: "low" | "medium" | "high";
  /** Give up after this long instead of leaving the rep waiting. No retry. */
  timeoutMs?: number;
};

export async function webResearchJson(
  o: WebResearchOptions,
): Promise<{ raw: unknown; model: string }> {
  const model = o.tier === "lookup" ? MODELS.lookup() : MODELS.scout();
  // The installed SDK's types predate the `web_search` tool, so the request
  // body is built untyped; the API accepts it as-is.
  const body = {
    model,
    reasoning: { effort: o.effort ?? "low" },
    tools: [{ type: "web_search", search_context_size: o.contextSize ?? "medium" }],
    text: { format: { type: "json_schema", name: o.name, schema: o.schema, strict: true } },
    input: [
      { role: "system", content: o.system },
      { role: "user", content: o.user },
    ],
  };
  const r = await openai().responses.create(
    body as unknown as Parameters<ReturnType<typeof openai>["responses"]["create"]>[0],
    o.timeoutMs ? { timeout: o.timeoutMs, maxRetries: 0 } : undefined,
  );
  const text = (r as { output_text?: string }).output_text ?? "";
  return { raw: parseModelJson(text), model };
}

/**
 * Account-level OpenAI failures, in plain words — or null if it's something
 * else. "Out of credits" comes back as HTTP 429, the same status as a rate
 * limit, so it has to be checked first: waiting a minute will not fix it.
 */
export function openAiProblem(msg: string): string | null {
  if (/api[ _]key/i.test(msg)) return "OpenAI isn't configured — add OPENAI_API_KEY.";
  if (/no credits|credit_balance|insufficient_quota|exceeded your current quota|billing/i.test(msg)) {
    return "The OpenAI account is out of credits — add credits at platform.openai.com (Settings → Billing).";
  }
  if (/rate limit|429/i.test(msg)) return "OpenAI rate limit hit — try again in a minute.";
  return null;
}

/** Turn a raw SDK error into something a salesperson can act on. */
export function webResearchError(e: unknown, what = "Search"): string {
  const msg = e instanceof Error ? e.message : String(e);
  const known = openAiProblem(msg);
  if (known) return known;
  if (/model.*(not found|does not exist|not supported)|web_search|reasoning/i.test(msg)) {
    return `The configured OpenAI model can't do web research (${MODELS.scout()} / ${MODELS.lookup()}). Check OPENAI_MODEL_SCOUT and OPENAI_MODEL_LOOKUP.`;
  }
  return `${what} failed: ${msg.slice(0, 160)}`;
}
