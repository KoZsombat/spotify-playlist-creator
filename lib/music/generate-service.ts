import { z } from "zod";
import type { SpotifyTrack } from "../spotify/types";
import type { GenerateResult, Intent, MatchSource } from "../types";
import type { GeneratedPlaylist, GenerateOptions, TrackSource } from "./generate";

export const TRACK_ID = /^[A-Za-z0-9]{22}$/;

export const generateRequestSchema = z.object({
  description: z.string().trim().min(3, "Describe the music first").max(1200),
  seedIds: z.array(z.string().regex(TRACK_ID, "Invalid track id")).max(200).default([]),
  includeSeeds: z.boolean().default(true),
  smart: z.boolean().default(true),
  limit: z.number().int().min(10).max(200).default(50),
});

export type GenerateRequest = z.infer<typeof generateRequestSchema>;

export type GenerateServiceDeps = {
  fetchTracks: (ids: readonly string[]) => Promise<SpotifyTrack[]>;
  interpret: (
    description: string,
    seeds: readonly SpotifyTrack[],
  ) => Promise<{
    intent: Intent;
    engine: "llm" | "heuristic";
  }>;
  resolveMatch: (
    smart: boolean,
    input: { description: string; intent: Intent; seeds: readonly SpotifyTrack[] },
  ) => Promise<{ artists: string[]; source: MatchSource }>;
  sourceFor: (intent: Intent) => TrackSource;
  generate: (options: GenerateOptions) => Promise<GeneratedPlaylist>;
  toTrack: (track: SpotifyTrack) => GenerateResult["tracks"][number];
};

/** Pure-ish orchestration behind POST /api/generate, with all I/O injected. */
export async function runGenerate(
  body: GenerateRequest,
  deps: GenerateServiceDeps,
): Promise<GenerateResult> {
  const seeds = body.seedIds.length > 0 ? await deps.fetchTracks(body.seedIds) : [];
  const interpreted = await deps.interpret(body.description, seeds);
  const match = await deps.resolveMatch(body.smart, {
    description: body.description,
    intent: interpreted.intent,
    seeds,
  });
  const generated = await deps.generate({
    intent: interpreted.intent,
    source: deps.sourceFor(interpreted.intent),
    seeds,
    relatedArtists: match.artists,
    limit: body.limit,
    includeSeeds: body.includeSeeds,
  });

  return {
    tracks: generated.tracks.map(deps.toTrack),
    intent: interpreted.intent,
    engine: interpreted.engine,
    stats: generated.stats,
    match: {
      mode: body.smart ? "smart" : "local",
      source: match.source,
      relatedArtists: match.artists.length,
    },
  };
}
