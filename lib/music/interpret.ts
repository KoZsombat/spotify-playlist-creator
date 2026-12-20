import type { InterpretResult } from "../types";
import { interpretHeuristic, summarizeIntent } from "./intent";
import { interpretWithLLM, resolveLlmKey, type LlmDeps } from "./llm";

/**
 * Deterministic parser always runs first. When LLM_API_KEY is configured, a
 * second pass refines the result and falls back silently on any failure.
 */
export async function interpretDescription(
  description: string,
  deps: LlmDeps = {},
): Promise<InterpretResult> {
  const heuristic = interpretHeuristic(description);
  heuristic.summary = summarizeIntent(heuristic);

  if (!resolveLlmKey(deps) || !description.trim()) {
    return { intent: heuristic, engine: "heuristic" };
  }

  const refined = await interpretWithLLM(description, heuristic, deps);
  if (!refined) return { intent: heuristic, engine: "heuristic" };
  return { intent: refined, engine: "llm" };
}
