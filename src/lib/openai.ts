import OpenAI from "openai";
import { env } from "./env";

let _client: OpenAI | null = null;

export function openai() {
  if (_client) return _client;
  if (!env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not configured");
  }
  _client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  return _client;
}

/**
 * OpenAI shuts down the GPT-4o and GPT-4.1 families on 2027-01-14. Vercel
 * still has OPENAI_MODEL_PRIMARY / OPENAI_MODEL_FAST pinned to them, so a
 * retired id is upgraded to its replacement here instead of failing.
 */
const RETIRED_MODELS: Record<string, string> = {
  "gpt-4o": "gpt-6.2-sol",
  "gpt-4.1": "gpt-6.2-sol",
  "gpt-4o-mini": "gpt-6-luna",
  "gpt-4.1-mini": "gpt-6-luna",
};
const current = (id: string) => RETIRED_MODELS[id] ?? id;

/**
 * The GPT-6 models are reasoning models: Chat Completions rejects
 * `temperature`, `presence_penalty` and `frequency_penalty` on them, so no
 * call site sets those.
 */
export const MODELS = {
  primary: () => current(env.OPENAI_MODEL_PRIMARY),
  fast: () => current(env.OPENAI_MODEL_FAST),
  embedding: () => env.OPENAI_EMBEDDING_MODEL,
  /** Open-ended web research (account + location scouting). */
  scout: () => current(env.OPENAI_MODEL_SCOUT),
  /** Single-business web lookup (address, Instagram). */
  lookup: () => current(env.OPENAI_MODEL_LOOKUP),
} as const;

/**
 * Pricing per 1M tokens (USD) for the most common Heaven's Leaf models.
 * Adjust if/when OpenAI pricing changes. Used to estimate AIJob.costUsd.
 */
const PRICING: Record<string, { input: number; output: number }> = {
  "gpt-4o": { input: 2.5, output: 10 },
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4.1": { input: 2.0, output: 8 },
  "gpt-4.1-mini": { input: 0.4, output: 1.6 },
  "gpt-6.3-astra": { input: 8, output: 40 },
  "gpt-6.2-sol": { input: 2, output: 10 },
  "gpt-6.1-terra": { input: 1, output: 5 },
  "gpt-6-luna": { input: 0.1, output: 0.5 },
};

export function estimateCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number,
) {
  const p = PRICING[model] ?? PRICING["gpt-6.2-sol"]!;
  return (promptTokens * p.input + completionTokens * p.output) / 1_000_000;
}
