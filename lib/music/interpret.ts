import type { SpotifyTrack } from "../spotify/types";
import type { InterpretResult } from "../types";
import { interpretHeuristic, summarizeIntent } from "./intent";
import { interpretWithLLM, resolveLlmKey, type LlmDeps } from "./llm";
import { applyPickTags, localPickTags } from "./pick-tags";

/**
 * Deterministic parser always runs first. When LLM_API_KEY is configured, a
 * second pass refines the result and falls back silently on any failure.
 */
export async function interpretDescription(
  description: string,
  deps: LlmDeps = {},
  seeds: readonly SpotifyTrack[] = [],
): Promise<InterpretResult> {
  const heuristic = applyPickTags(interpretHeuristic(description), localPickTags(seeds));
  heuristic.summary = summarizeIntent(heuristic);

  if (!resolveLlmKey(deps) || !description.trim()) {
    return { intent: heuristic, engine: "heuristic" };
  }

  const refined = await interpretWithLLM(description, heuristic, deps, seeds);
  if (!refined) return { intent: heuristic, engine: "heuristic" };
  return { intent: refined, engine: "llm" };
}
