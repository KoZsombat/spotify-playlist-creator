import { describe, expect, test } from "bun:test";
import type { SpotifyTrack } from "../spotify/types";
import type { Intent, MatchSource } from "../types";
import { generateRequestSchema, runGenerate } from "./generate-service";
import type { GenerateOptions } from "./generate";

const SEED_ID = "A".repeat(22);

const INTENT: Intent = {
  genres: ["synthwave"],
  moods: ["rainy"],
  occasions: ["drive"],
  languages: [],
  keywords: [],
  excludeKeywords: [],
  excludeTags: [],
  includeArtists: [],
  excludeArtists: [],
  energy: 0.4,
  popularityTarget: 55,
  yearRange: [1980, 1989],
  instrumental: true,
  explicitAllowed: false,
  maxPerArtist: 2,
  evidence: [],
  summary: "",
};

function makeTrack(id: string): SpotifyTrack {
  return {
    id,
    name: `track ${id}`,
    uri: `spotify:track:${id}`,
    duration_ms: 180_000,
    explicit: false,
    artists: [{ id: `artist-${id}`, name: "Artist" }],
    album: { id: `album-${id}`, name: "Album", images: [] },
  };
}

function makeDeps(overrides: Partial<Parameters<typeof runGenerate>[1]> = {}) {
  const calls = {
    fetchTracks: [] as (readonly string[])[],
    resolveMatch: [] as { smart: boolean; seeds: readonly SpotifyTrack[] }[],
    generate: [] as GenerateOptions[],
  };
  const seed = makeTrack(SEED_ID);
  const deps: Parameters<typeof runGenerate>[1] = {
    fetchTracks: async (ids) => {
      calls.fetchTracks.push(ids);
      return ids.map((id) => makeTrack(id));
    },
    interpret: async () => ({ intent: INTENT, engine: "heuristic" }),
    resolveMatch: async (smart, input) => {
      calls.resolveMatch.push({ smart, seeds: input.seeds });
      const source: MatchSource = smart ? "llm" : "none";
      return smart
        ? { artists: ["Slowdive", "Beach House"], source }
        : { artists: [], source };
    },
    sourceFor: () => ({ search: async () => [] }),
    generate: async (options) => {
      calls.generate.push(options);
      return {
        tracks: [seed],
        stats: {
          queries: 3,
          candidates: 1,
          sourceTracks: options.seeds?.length ?? 0,
          artistCap: 1,
          warnings: [],
        },
      };
    },
    toTrack: (track) => ({
      id: track.id,
      name: track.name,
      artists: "Artist",
      artistIds: ["artist-1"],
      album: "Album",
      albumImage: null,
      durationMs: 180_000,
      explicit: false,
      year: 1985,
      url: `https://open.spotify.com/track/${track.id}`,
      uri: track.uri,
    }),
    ...overrides,
  };
  return { deps, calls };
}

describe("generateRequestSchema", () => {
  test("defaults smart to true and rejects short descriptions or bad seed ids", () => {
    const parsed = generateRequestSchema.parse({ description: "rainy synthwave" });
    expect(parsed).toEqual({
      description: "rainy synthwave",
      seedIds: [],
      includeSeeds: true,
      smart: true,
      limit: 50,
    });

    expect(
      generateRequestSchema.safeParse({ description: "no", smart: false }).success,
    ).toBe(false);
    expect(
      generateRequestSchema.safeParse({
        description: "rainy synthwave",
        seedIds: ["not-a-track-id"],
      }).success,
    ).toBe(false);
  });
});

describe("runGenerate", () => {
  test("smart default passes related artists into generation and returns match metadata", async () => {
    const { deps, calls } = makeDeps();
    const body = generateRequestSchema.parse({
      description: "rainy synthwave, 80s only",
      seedIds: [SEED_ID],
      limit: 10,
    });

    const result = await runGenerate(body, deps);

    expect(calls.fetchTracks).toEqual([[SEED_ID]]);
    expect(calls.resolveMatch).toHaveLength(1);
    expect(calls.resolveMatch[0]?.smart).toBe(true);
    expect(calls.resolveMatch[0]?.seeds.map((track) => track.id)).toEqual([SEED_ID]);
    expect(calls.generate).toHaveLength(1);
    expect(calls.generate[0]?.relatedArtists).toEqual(["Slowdive", "Beach House"]);
    expect(calls.generate[0]?.limit).toBe(10);
    expect(result.tracks.map((track) => track.id)).toEqual([SEED_ID]);
    expect(result.engine).toBe("heuristic");
    expect(result.match).toEqual({
      mode: "smart",
      source: "llm",
      relatedArtists: 2,
    });
  });

  test("smart false reports local mode, passes no related artists, and skips seed fetch without ids", async () => {
    const { deps, calls } = makeDeps();
    const body = generateRequestSchema.parse({
      description: "rainy synthwave",
      smart: false,
    });

    const result = await runGenerate(body, deps);

    expect(calls.fetchTracks).toEqual([]);
    expect(calls.resolveMatch[0]?.smart).toBe(false);
    expect(calls.generate[0]?.relatedArtists).toEqual([]);
    expect(result.match).toEqual({
      mode: "local",
      source: "none",
      relatedArtists: 0,
    });
  });
});
