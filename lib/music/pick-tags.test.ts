import { describe, expect, test } from "bun:test";
import type { SpotifyTrack } from "../spotify/types";
import type { Intent } from "../types";
import { runGenerate } from "./generate-service";
import { interpretDescription } from "./interpret";
import { applyPickTags, localPickTags } from "./pick-tags";

function makeTrack(id: string, overrides: Partial<SpotifyTrack> = {}): SpotifyTrack {
  return {
    id,
    name: `Track ${id}`,
    uri: `spotify:track:${id}`,
    duration_ms: 180_000,
    explicit: false,
    artists: [{ id: `artist-${id}`, name: `Artist ${id}` }],
    album: { id: `album-${id}`, name: `Album ${id}`, images: [] },
    ...overrides,
  };
}

function makeIntent(overrides: Partial<Intent> = {}): Intent {
  return {
    genres: [],
    moods: [],
    occasions: [],
    languages: [],
    keywords: [],
    excludeKeywords: [],
    excludeTags: [],
    includeArtists: [],
    excludeArtists: [],
    energy: 0.5,
    popularityTarget: 55,
    yearRange: null,
    instrumental: false,
    explicitAllowed: true,
    maxPerArtist: 2,
    evidence: [],
    summary: "",
    ...overrides,
  };
}

describe("localPickTags", () => {
  test("extracts picked primary artists and lexicon tags from track metadata", () => {
    const seed = makeTrack("1", {
      name: "Chill Lo-fi Beats",
      album: { id: "album-1", name: "Study Rainy", images: [] },
      artists: [{ id: "artist-1", name: "Neon Artist" }],
    });

    const tags = localPickTags([seed]);

    expect(tags.artists).toEqual(["Neon Artist"]);
    expect(tags.genres).toContain("lo-fi");
    expect(tags.moods).toContain("chill");
    expect(tags.occasions).toContain("study");
  });

  test("keeps every distinct picked primary artist", () => {
    const seeds = Array.from({ length: 9 }, (_, index) =>
      makeTrack(`seed-${index}`, {
        artists: [{ id: `artist-${index}`, name: `Artist ${index}` }],
      }),
    );

    expect(localPickTags(seeds).artists).toEqual([
      "Artist 0",
      "Artist 1",
      "Artist 2",
      "Artist 3",
      "Artist 4",
      "Artist 5",
      "Artist 6",
      "Artist 7",
      "Artist 8",
    ]);
  });

  test("returns no tags when there are no picks", () => {
    expect(localPickTags([])).toEqual({
      artists: [],
      genres: [],
      moods: [],
      occasions: [],
      keywords: [],
    });
  });
});

describe("applyPickTags", () => {
  test("merges pick tags and marks only new evidence as pick-derived", () => {
    const intent = makeIntent({
      genres: ["synthwave"],
      evidence: [{ label: "synthwave", kind: "genre" }],
    });

    const merged = applyPickTags(intent, {
      artists: ["Neon Artist"],
      genres: ["synthwave", "darkwave"],
      moods: ["rainy"],
      occasions: ["night drive"],
      keywords: ["neon"],
    });

    expect(merged.genres).toEqual(["synthwave", "darkwave"]);
    expect(merged.moods).toEqual(["rainy"]);
    expect(merged.occasions).toEqual(["night drive"]);
    expect(merged.keywords).toEqual(["neon"]);
    expect(merged.evidence).toEqual([
      { label: "synthwave", kind: "genre" },
      { label: "Neon Artist", kind: "seed", source: "picks" },
      { label: "darkwave", kind: "genre", source: "picks" },
      { label: "rainy", kind: "mood", source: "picks" },
      { label: "night drive", kind: "occasion", source: "picks" },
      { label: "neon", kind: "keyword", source: "picks" },
    ]);
    expect(merged.summary).toContain("darkwave");
    expect(intent.genres).toEqual(["synthwave"]);
    expect(intent.evidence).toHaveLength(1);
  });

  test("does not duplicate tags already present in the brief", () => {
    const merged = applyPickTags(
      makeIntent({ genres: ["darkwave"], evidence: [{ label: "Darkwave", kind: "genre" }] }),
      { genres: ["darkwave"], moods: ["darkwave"] },
    );

    expect(merged.genres).toEqual(["darkwave"]);
    expect(merged.evidence).toEqual([{ label: "Darkwave", kind: "genre" }]);
  });
});

describe("interpretDescription pick integration", () => {
  test("includes local pick tags without an LLM key", async () => {
    const seed = makeTrack("1", {
      name: "Chill Lo-fi Beats",
      album: { id: "album-1", name: "Study Rainy", images: [] },
      artists: [{ id: "artist-1", name: "Neon Artist" }],
    });

    const result = await interpretDescription("late night coding", {}, [seed]);

    expect(result.engine).toBe("heuristic");
    expect(result.intent.genres).toContain("lo-fi");
    expect(result.intent.evidence).toContainEqual({
      label: "Neon Artist",
      kind: "seed",
      source: "picks",
    });
    expect(result.intent.evidence).toContainEqual({
      label: "lo-fi",
      kind: "genre",
      source: "picks",
    });
  });

  test("runGenerate passes fetched seeds into interpretation", async () => {
    const seen: (readonly SpotifyTrack[])[] = [];
    const seed = makeTrack("A".repeat(22));

    await runGenerate(
      {
        description: "rainy synthwave",
        seedIds: [seed.id],
        includeSeeds: true,
        smart: false,
        limit: 10,
      },
      {
        fetchTracks: async () => [seed],
        interpret: async (_description, seeds) => {
          seen.push(seeds);
          return {
            intent: makeIntent({ genres: ["synthwave"], summary: "synthwave" }),
            engine: "heuristic",
          };
        },
        resolveMatch: async () => ({ artists: [], source: "none" }),
        sourceFor: () => ({ search: async () => [] }),
        generate: async () => ({
          tracks: [],
          stats: { queries: 0, candidates: 0, sourceTracks: 0, artistCap: 0, warnings: [] },
        }),
        toTrack: (track) => ({
          id: track.id,
          name: track.name,
          artists: "Neon Artist",
          artistIds: ["artist-1"],
          album: "Album",
          albumImage: null,
          durationMs: 180_000,
          explicit: false,
          year: null,
          url: "https://open.spotify.com/track/x",
          uri: track.uri,
        }),
      },
    );

    expect(seen).toHaveLength(1);
    expect(seen[0]?.map((track) => track.id)).toEqual([seed.id]);
  });
});
