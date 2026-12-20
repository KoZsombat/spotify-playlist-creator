import { describe, expect, mock, test } from "bun:test";
import type { SpotifyTrack } from "../spotify/types";
import type { Intent } from "../types";
import { generateTracks, type TrackSource } from "./generate";
import { interpretHeuristic, summarizeIntent } from "./intent";
import { planQueries } from "./planner";

type FakeTrack = SpotifyTrack & { genres: string[] };

const ARTISTS = Array.from({ length: 40 }, (_, index) => ({
  id: `artist-${index}`,
  name: `Artist ${index}`,
}));

const GENRE_POOL = [
  "synthwave",
  "chill",
  "rock",
  "pop",
  "hip hop",
  "ambient",
  "instrumental",
  "lofi",
  "jazz",
];

function buildCatalog(): FakeTrack[] {
  const tracks: FakeTrack[] = [];
  for (let index = 0; index < 400; index++) {
    const artist = ARTISTS[index % ARTISTS.length];
    if (!artist) continue;
    const genres = [
      GENRE_POOL[index % GENRE_POOL.length] ?? "pop",
      GENRE_POOL[(index + 3) % GENRE_POOL.length] ?? "chill",
    ];
    const year = 1970 + (index % 56);
    const id = `track-${index}`;
    tracks.push({
      id,
      name: `${genres[0]} song ${index}`,
      uri: `spotify:track:${id}`,
      duration_ms: 180_000 + index * 100,
      explicit: index % 7 === 0,
      popularity: 20 + (index % 70),
      artists: [artist],
      album: {
        id: `album-${index}`,
        name: `${genres[0]} album ${index}`,
        release_date: `${year}-05-01`,
        images: [{ url: `https://img/${index}`, height: 640, width: 640 }],
      },
      external_urls: { spotify: `https://open.spotify.com/track/${id}` },
      genres,
    });
  }
  return tracks;
}

const CATALOG = buildCatalog();

function fakeSource(calls: string[] = []): TrackSource {
  return {
    async search(query, limit) {
      calls.push(query);
      const tokens = query
        .replace(/\b\w+:/g, " ")
        .replace(/"/g, " ")
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(
          (token) =>
            token.length > 2 &&
            !["hits", "songs", "music", "mix", "popular", "playlist", "the", "and"].includes(
              token,
            ),
        );
      if (tokens.length === 0) return [];
      return CATALOG.filter((track) => {
        const haystack = `${track.name} ${track.album.name} ${track.artists
          .map((artist) => artist.name)
          .join(" ")} ${track.genres.join(" ")}`.toLowerCase();
        return tokens.some((token) => haystack.includes(token));
      }).slice(0, limit);
    },
  };
}

function intentFrom(description: string): Intent {
  const intent = interpretHeuristic(description);
  intent.summary = summarizeIntent(intent);
  return intent;
}

describe("interpretHeuristic", () => {
  test("extracts genre, mood, era, instrumental and clean filters", () => {
    const intent = intentFrom(
      "chill lofi beats for studying, instrumental, 90s, clean",
    );
    expect(intent.genres).toContain("lo-fi");
    expect(intent.moods).toContain("chill");
    expect(intent.occasions).toContain("study");
    expect(intent.instrumental).toBe(true);
    expect(intent.explicitAllowed).toBe(false);
    expect(intent.yearRange).toEqual([1990, 1999]);
  });

  test("moves negated genres into exclusions", () => {
    const intent = intentFrom("synthwave but no rock and no sad songs");
    expect(intent.genres).toContain("synthwave");
    expect(intent.genres).not.toContain("rock");
    expect(intent.moods).not.toContain("sad");
    expect(intent.excludeTags).toContain("rock");
  });

  test("prefers the longest alias so pop punk is not pop", () => {
    const intent = intentFrom("pop punk for a skate session");
    expect(intent.genres).toContain("pop punk");
    expect(intent.genres).not.toContain("pop");
  });

  test("parses open-ended years like 2015+", () => {
    expect(intentFrom("hip hop, 2015+ only").yearRange).toEqual([2015, 2026]);
    expect(intentFrom("indie since 2018").yearRange).toEqual([2018, 2026]);
  });

  test("pulls named artists out of the text", () => {
    const intent = intentFrom("something similar to Tame Impala and Fred again, mellow");
    expect(intent.includeArtists.map((a) => a.toLowerCase())).toEqual(
      expect.arrayContaining(["tame impala"]),
    );
  });
});

describe("generateTracks", () => {
  test("fills 50 unique tracks while enforcing artist diversity", async () => {
    const intent = intentFrom("rainy synthwave and chill songs, clean");
    const result = await generateTracks({ intent, source: fakeSource(), limit: 50 });

    expect(result.tracks).toHaveLength(50);
    expect(new Set(result.tracks.map((track) => track.id)).size).toBe(50);
    expect(result.tracks.every((track) => track.explicit === false)).toBe(true);

    const perArtist = new Map<string, number>();
    for (const track of result.tracks) {
      for (const id of track.artists.map((artist) => artist.id)) {
        perArtist.set(id, (perArtist.get(id) ?? 0) + 1);
      }
    }
    expect(Math.max(...perArtist.values())).toBeLessThanOrEqual(2);
  });

  test("includes seeds and honors excluded genres", async () => {
    const intent = intentFrom("synthwave but no rock");
    const seed = CATALOG[0] as SpotifyTrack;
    const result = await generateTracks({
      intent,
      source: fakeSource(),
      seeds: [seed],
      limit: 50,
    });

    expect(result.tracks.some((track) => track.id === seed.id)).toBe(true);
    const rockTracks = result.tracks.filter((track) =>
      String(track.album.name).includes("rock"),
    );
    expect(rockTracks).toHaveLength(0);
    expect(result.stats.sourceTracks).toBe(1);
  });

  test("uses 200 picks without searching when they fill the playlist", async () => {
    const intent = intentFrom("anything");
    const calls: string[] = [];
    const seeds = CATALOG.slice(0, 200) as SpotifyTrack[];
    const result = await generateTracks({
      intent,
      source: fakeSource(calls),
      seeds,
      limit: 200,
    });

    expect(calls).toHaveLength(0);
    expect(result.tracks.map((track) => track.id)).toEqual(
      seeds.map((track) => track.id),
    );
    expect(result.stats.sourceTracks).toBe(200);
  });

  test("is deterministic for identical input", async () => {
    const intent = intentFrom("late night synthwave drive");
    const first = await generateTracks({ intent, source: fakeSource(), limit: 50 });
    const second = await generateTracks({ intent, source: fakeSource(), limit: 50 });
    expect(first.tracks.map((track) => track.id)).toEqual(
      second.tracks.map((track) => track.id),
    );
  });

  test("never exceeds the requested limit and still returns something when the pool is small", async () => {
    const intent = intentFrom("jazz");
    const source: TrackSource = {
      async search() {
        return CATALOG.slice(0, 5);
      },
    };
    const result = await generateTracks({ intent, source, limit: 50 });
    expect(result.tracks.length).toBe(5);
  });
});

type TrackInput = {
  id: string;
  artistId?: string;
  artistName?: string;
  name?: string;
  album?: string;
  year?: number | null;
};

function makeTrack({
  id,
  artistId = `artist-${id}`,
  artistName = `Artist ${id}`,
  name = `track ${id}`,
  album = `album ${id}`,
  year = 2000,
}: TrackInput): SpotifyTrack {
  return {
    id,
    name,
    uri: `spotify:track:${id}`,
    duration_ms: 180_000,
    explicit: false,
    artists: [{ id: artistId, name: artistName }],
    album: {
      id: `album-${id}`,
      name: album,
      ...(year !== null ? { release_date: `${year}-01-01` } : {}),
      images: [],
    },
  };
}

describe("query hygiene", () => {
  test("unquoted junk words never become queries; quoted phrases do", async () => {
    const calls: string[] = [];
    const intent = intentFrom(
      'synthwave, cheesy welcome tunes, clean and slow, "neon skyline"',
    );
    expect(intent.keywords).toEqual(["neon skyline"]);

    await generateTracks({ intent, source: fakeSource(calls), limit: 50 });
    expect(calls.length).toBeGreaterThan(0);
    for (const query of calls) {
      const lower = query.toLowerCase();
      for (const junk of ["cheesy", "welcome", "clean", "slow"]) {
        expect(lower).not.toContain(junk);
      }
    }
    expect(calls).toContain('"neon skyline" genre:"synthwave"');
  });

  test("wide era ranges are sliced into decade queries within the plan cap", () => {
    const intent = intentFrom("rock pop jazz, 50s, 2020s, \"night drive\", \"slow burn\", \"open road\"");
    const plans = planQueries(intent, ["A", "B", "C", "D", "E", "F", "G"]);
    expect(plans.length).toBeLessThanOrEqual(18);
    expect(plans.some((plan) => plan.q === 'genre:"rock"')).toBe(false);
    expect(plans.some((plan) => plan.group === "era" && plan.weight === 0.9)).toBe(true);
    for (const plan of plans.filter((entry) => entry.group === "era")) {
      expect(plan.q).toMatch(/year:\d{4}-\d{4}$/);
    }
  });

  test("never emits tag:hipster or bare language/instrumental queries", () => {
    const intent = intentFrom("underground spanish instrumental synthwave for coding");
    expect(intent.popularityTarget).toBeLessThanOrEqual(45);
    expect(intent.languages).toContain("spanish");
    expect(intent.instrumental).toBe(true);

    const plans = planQueries(intent);
    const queries = plans.map((plan) => plan.q.toLowerCase());
    expect(queries.some((query) => query.includes("tag:hipster"))).toBe(false);
    expect(queries.some((query) => query.includes("instrumental"))).toBe(false);
    expect(queries.some((query) => query.includes("spanish"))).toBe(false);
    for (const plan of plans) {
      expect(["seed", "genre", "keyword", "era", "fallback"]).toContain(plan.group);
    }
  });

  test("seed artist queries are deduped and capped at eight", () => {
    const intent = intentFrom("synthwave");
    const plans = planQueries(intent, [
      "A",
      "a",
      "B",
      "C",
      "D",
      "E",
      "F",
      "G",
      "H",
      "I",
    ]);
    const seedQueries = plans.filter((plan) => plan.group === "seed").map((plan) => plan.q);
    expect(seedQueries).toEqual([
      'artist:"A"',
      'artist:"B"',
      'artist:"C"',
      'artist:"D"',
      'artist:"E"',
      'artist:"F"',
      'artist:"G"',
      'artist:"H"',
    ]);
  });

  test("era-only briefs use year field filters instead of catalog fallback", () => {
    const plans = planQueries(intentFrom("80s only"));
    expect(plans.map((plan) => plan.q)).toEqual(["year:1980-1989"]);
    expect(plans.every((plan) => plan.group === "era")).toBe(true);

    const wide = planQueries(intentFrom("classics"));
    expect(wide.length).toBeGreaterThan(1);
    expect(wide.every((plan) => /^year:\d{4}-\d{4}$/.test(plan.q))).toBe(true);
  });

  test("artist names cannot break quoted Spotify fields", () => {
    const plans = planQueries(
      intentFrom("synthwave"),
      ['Bad" Artist\nName'],
      ['Rel" Artist'],
    );
    expect(plans.find((plan) => plan.group === "seed")?.q).toBe(
      'artist:"Bad Artist Name"',
    );
    expect(plans.find((plan) => plan.group === "related")?.q).toBe(
      'artist:"Rel Artist"',
    );
    for (const plan of plans) {
      expect(plan.q).not.toMatch(/["\r\n]{2,}/);
    }
  });
});

describe("strict deterministic matching", () => {
  test("80s only emits an era filter and rejects out-of-era tracks served by the source", async () => {
    const calls: string[] = [];
    const intent = intentFrom("synthwave, 80s only");
    const inEra = makeTrack({ id: "in-era", artistId: "a1", year: 1985, name: "in era" });
    const outEra = makeTrack({ id: "out-era", artistId: "a2", year: 1995, name: "out era" });
    const older = makeTrack({ id: "older", artistId: "a3", year: 1979, name: "older" });
    const noDate = makeTrack({ id: "no-date", artistId: "a4", year: null, name: "no date" });
    const source: TrackSource = {
      async search(query, limit) {
        calls.push(query);
        return [inEra, outEra, older, noDate].slice(0, limit);
      },
    };

    const result = await generateTracks({ intent, source, limit: 10 });
    expect(
      calls.some(
        (query) => query.includes('genre:"synthwave"') && query.includes("year:1980-1989"),
      ),
    ).toBe(true);
    expect(calls.some((query) => query === 'genre:"synthwave"')).toBe(false);
    expect(result.tracks.map((track) => track.id)).toEqual(["in-era"]);
  });

  test("thin pool returns fewer tracks with one warning and no catalog filler", async () => {
    const calls: string[] = [];
    const pool = Array.from({ length: 5 }, (_, index) =>
      makeTrack({
        id: `jazz-${index}`,
        artistId: `jazz-artist-${index}`,
        name: `jazz song ${index}`,
        album: `jazz album ${index}`,
        year: 2000 + index,
      }),
    );
    const unrelated = makeTrack({ id: "unrelated", name: "pop hit", album: "pop album" });
    const source: TrackSource = {
      async search(query, limit) {
        calls.push(query);
        if (query === "popular hits" || query === "indie mix") {
          return [unrelated].slice(0, limit);
        }
        return pool.slice(0, limit);
      },
    };

    const intent = intentFrom("jazz");
    const result = await generateTracks({ intent, source, limit: 50 });
    expect(calls.some((query) => query === "popular hits" || query === "indie mix")).toBe(false);
    expect(result.tracks).toHaveLength(5);
    expect(result.tracks.some((track) => track.id === "unrelated")).toBe(false);
    expect(result.stats.warnings).toEqual([
      "Only 5 of 50 matching tracks were found; off-brief filler was not added.",
    ]);
  });

  test("generic fallback runs only when no structured intent exists", async () => {
    const calls: string[] = [];
    const first = makeTrack({ id: "fallback-1", name: "hit one" });
    const second = makeTrack({ id: "fallback-2", name: "indie one" });
    const source: TrackSource = {
      async search(query, limit) {
        calls.push(query);
        return (query === "popular hits" ? [first] : [second]).slice(0, limit);
      },
    };

    const intent = intentFrom("please make it nice");
    expect(intent.genres).toHaveLength(0);
    expect(intent.keywords).toHaveLength(0);
    expect(intent.yearRange).toBeNull();

    const result = await generateTracks({ intent, source, limit: 10 });
    expect(calls.slice().sort()).toEqual(["indie mix", "popular hits"]);
    expect(result.tracks.map((track) => track.id).sort()).toEqual([
      "fallback-1",
      "fallback-2",
    ]);
  });

  test("an empty Spotify pool returns an empty list with a warning instead of throwing", async () => {
    const intent = intentFrom("synthwave");
    const source: TrackSource = {
      async search() {
        return [];
      },
    };

    const result = await generateTracks({ intent, source, limit: 10 });
    expect(result.tracks).toEqual([]);
    expect(result.stats.candidates).toBe(0);
    expect(result.stats.warnings).toEqual([
      "Only 0 of 10 matching tracks were found; off-brief filler was not added.",
    ]);
  });

  test("returns an empty list with a warning when every candidate is filtered out", async () => {
    const calls: string[] = [];
    const intent = intentFrom("synthwave, 80s only");
    const source: TrackSource = {
      async search(query, limit) {
        calls.push(query);
        return [makeTrack({ id: "out-1", year: 2020, name: "out one" })].slice(0, limit);
      },
    };

    const result = await generateTracks({ intent, source, limit: 10 });
    expect(calls.length).toBeGreaterThan(0);
    expect(result.tracks).toEqual([]);
    expect(result.stats.warnings).toEqual([
      "Only 0 of 10 matching tracks were found; off-brief filler was not added.",
    ]);
  });

  test("seed artists are queried and the per-artist cap holds", async () => {
    const calls: string[] = [];
    const seedA = makeTrack({
      id: "seed-a",
      artistId: "artist-a",
      artistName: "Seed Alpha",
      name: "seed a",
    });
    const seedB = makeTrack({
      id: "seed-b",
      artistId: "artist-b",
      artistName: "Seed Beta",
      name: "seed b",
    });
    const manyA = Array.from({ length: 5 }, (_, index) =>
      makeTrack({
        id: `a-${index}`,
        artistId: "artist-a",
        artistName: "Seed Alpha",
        name: `alpha song ${index}`,
        album: `alpha album ${index}`,
      }),
    );
    const manyB = Array.from({ length: 5 }, (_, index) =>
      makeTrack({
        id: `b-${index}`,
        artistId: "artist-b",
        artistName: "Seed Beta",
        name: `beta song ${index}`,
        album: `beta album ${index}`,
      }),
    );
    const source: TrackSource = {
      async search(query, limit) {
        calls.push(query);
        if (query.includes('artist:"Seed Alpha"')) return manyA.slice(0, limit);
        if (query.includes('artist:"Seed Beta"')) return manyB.slice(0, limit);
        return [];
      },
    };

    const intent = intentFrom("synthwave");
    const result = await generateTracks({
      intent,
      source,
      seeds: [seedA, seedB],
      limit: 4,
    });
    expect(calls).toContain('artist:"Seed Alpha"');
    expect(calls).toContain('artist:"Seed Beta"');

    const counts = new Map<string, number>();
    for (const track of result.tracks) {
      for (const artist of track.artists) {
        counts.set(artist.id, (counts.get(artist.id) ?? 0) + 1);
      }
    }
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
    expect(result.tracks.filter((track) => track.id === "seed-a")).toHaveLength(1);
  });
});

describe("smart match related artists", () => {
  test("queries related artists and ranks their tracks ahead of plain genre results", async () => {
    const calls: string[] = [];
    const relatedTrack = makeTrack({
      id: "rel-1",
      artistId: "rel-artist",
      artistName: "Similar One",
      name: "related one",
    });
    const genreTrack = makeTrack({
      id: "genre-1",
      artistId: "genre-artist",
      artistName: "Genre Act",
      name: "genre one",
    });
    const source: TrackSource = {
      async search(query, limit) {
        calls.push(query);
        if (query.includes('artist:"Similar One"')) return [relatedTrack].slice(0, limit);
        if (query.includes('artist:"Similar Two"')) return [];
        if (query.includes('genre:"synthwave"')) return [genreTrack].slice(0, limit);
        return [];
      },
    };

    const intent = intentFrom("synthwave");
    const result = await generateTracks({
      intent,
      source,
      limit: 10,
      relatedArtists: ["Similar One", "Similar Two"],
    });

    expect(calls).toContain('artist:"Similar One"');
    expect(calls).toContain('artist:"Similar Two"');
    expect(result.tracks[0]?.artists[0]?.name).toBe("Similar One");

    const plans = planQueries(intent, [], ["Similar One", "Similar Two"]);
    const relatedPlans = plans.filter((plan) => plan.group === "related");
    expect(relatedPlans.map((plan) => plan.q)).toEqual([
      'artist:"Similar One"',
      'artist:"Similar Two"',
    ]);
    expect(relatedPlans.every((plan) => plan.weight === 1.2)).toBe(true);
  });

  test("ranks seed artists above related artists and related above plain genre hits", async () => {
    const seedAct = makeTrack({
      id: "seed-act-track",
      artistId: "seed-act-id",
      artistName: "Seed Act",
      name: "seed act song",
    });
    const relatedAct = makeTrack({
      id: "related-act-track",
      artistId: "related-act-id",
      artistName: "Similar One",
      name: "related act song",
    });
    const plain = makeTrack({
      id: "plain-track",
      artistId: "plain-id",
      artistName: "Plain Act",
      name: "plain song",
    });
    const source: TrackSource = {
      async search(query, limit) {
        if (query.includes('genre:"synthwave"')) {
          return [plain, relatedAct, seedAct].slice(0, limit);
        }
        return [];
      },
    };

    const intent = intentFrom("synthwave");
    const result = await generateTracks({
      intent,
      source,
      seeds: [makeTrack({ id: "seed-song", artistId: "seed-act-id", artistName: "Seed Act" })],
      includeSeeds: false,
      limit: 10,
      relatedArtists: ["Similar One"],
    });

    expect(result.tracks.map((track) => track.id)).toEqual([
      "seed-act-track",
      "related-act-track",
      "plain-track",
    ]);
  });

  test("related queries skip seeds, dedupe case-insensitively and cap at six", () => {
    const intent = intentFrom("synthwave");
    const plans = planQueries(
      intent,
      ["Seed A"],
      ["seed a", "R1", "r1", "R2", "R3", "R4", "R5", "R6", "R7"],
    );
    const related = plans.filter((plan) => plan.group === "related");
    expect(related.map((plan) => plan.q)).toEqual([
      'artist:"R1"',
      'artist:"R2"',
      'artist:"R3"',
      'artist:"R4"',
      'artist:"R5"',
      'artist:"R6"',
    ]);
    expect(related.every((plan) => plan.weight === 1.2)).toBe(true);
    expect(plans.filter((plan) => plan.group === "seed").map((plan) => plan.q)).toEqual([
      'artist:"Seed A"',
    ]);
    expect(plans.filter((plan) => plan.q === 'artist:"Seed A"')).toHaveLength(1);
  });

  test("full seed and related budgets still leave room for genre queries", () => {
    const intent = intentFrom("synthwave jazz");
    const seeds = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"];
    const related = ["R1", "R2", "R3", "R4", "R5", "R6"];
    const plans = planQueries(intent, seeds, related);
    expect(plans.filter((plan) => plan.group === "seed")).toHaveLength(8);
    expect(plans.filter((plan) => plan.group === "related")).toHaveLength(6);
    expect(plans.some((plan) => plan.q === 'genre:"synthwave"')).toBe(true);
    expect(plans.length).toBeLessThanOrEqual(18);
  });

  test("query budget keeps all seeds, related artists and genres before extra quoted keywords", () => {
    const intent = intentFrom('synthwave jazz ambient "slow" "night" "burn"');
    const seeds = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"];
    const related = ["R1", "R2", "R3", "R4", "R5", "R6"];
    const plans = planQueries(intent, seeds, related);

    expect(plans).toHaveLength(18);
    expect(plans.filter((plan) => plan.group === "seed")).toHaveLength(8);
    expect(plans.filter((plan) => plan.group === "related")).toHaveLength(6);
    expect(plans.filter((plan) => plan.group === "genre")).toHaveLength(3);
    const keywords = plans.filter((plan) => plan.group === "keyword");
    expect(keywords).toHaveLength(1);
    expect(keywords[0]?.q).toContain('"slow"');
    expect(plans.length).toBeLessThanOrEqual(18);
  });

  test("short-range era filters apply to related artist queries", () => {
    const intent = intentFrom("synthwave, 80s only");
    const plans = planQueries(intent, [], ["Slowdive"]);
    expect(plans.find((plan) => plan.group === "related")?.q).toBe(
      'artist:"Slowdive" year:1980-1989',
    );

    const wideIntent = intentFrom("rock, 50s, 2020s");
    const widePlans = planQueries(wideIntent, [], ["Slowdive"]);
    expect(widePlans.find((plan) => plan.group === "related")?.q).toBe('artist:"Slowdive"');
  });

  test("related artists are not queried when none are provided", () => {
    const plans = planQueries(intentFrom("synthwave"));
    expect(plans.some((plan) => plan.group === "related")).toBe(false);
  });

  test("artist field queries drop fuzzy Spotify matches by other artists", async () => {
    const wrongArtist = makeTrack({
      id: "lush-lotus",
      artistId: "lotus-id",
      artistName: "Lush Lotus",
      name: "New Chapter",
    });
    const rightArtist = makeTrack({
      id: "real-lush",
      artistId: "lush-id",
      artistName: "Lush",
      name: "Sweetness and Light",
    });
    const source: TrackSource = {
      async search(query, limit) {
        if (query === 'artist:"Lush"') return [wrongArtist, rightArtist].slice(0, limit);
        return [];
      },
    };

    const result = await generateTracks({
      intent: intentFrom("dreamy shoegaze"),
      source,
      relatedArtists: ["Lush"],
      limit: 10,
    });
    expect(result.tracks.map((track) => track.id)).toEqual(["real-lush"]);
  });
});

describe("spotify provider", () => {
  test("empty genre search does not trigger a plain-text second search", async () => {
    const calls: { query: string; limit?: number; market?: string }[] = [];
    mock.module("../spotify/app-token", () => ({
      getAppAccessToken: async () => "app-token",
    }));
    mock.module("../session", () => ({
      getSpotifyAccessToken: async () => "user-token",
      requireUser: async () => ({ id: "user-1" }),
    }));
    mock.module("../spotify/client", () => ({
      SpotifyError: class SpotifyError extends Error {
        constructor(
          readonly status: number,
          message: string,
        ) {
          super(message);
        }
      },
      searchTracks: async (
        _token: string,
        query: string,
        options: { limit?: number; market?: string } = {},
      ) => {
        calls.push({ query, limit: options.limit, market: options.market });
        return [];
      },
    }));

    // Dynamic import so the module mocks above are applied before provider loads.
    const { spotifyTrackSource } = await import("../spotify/provider");
    const tracks = await spotifyTrackSource("US").search('genre:"nonexistent-tag"', 5);
    expect(tracks).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.query).toBe('genre:"nonexistent-tag"');
  });
});
