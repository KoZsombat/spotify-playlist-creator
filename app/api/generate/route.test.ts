import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { HttpError } from "../../../lib/http";
import * as generateModule from "../../../lib/music/generate";
import type { GeneratedPlaylist, GenerateOptions } from "../../../lib/music/generate";
import * as interpretModule from "../../../lib/music/interpret";
import * as similarModule from "../../../lib/music/similar";
import type { SimilarInput } from "../../../lib/music/similar";
import * as clientModule from "../../../lib/spotify/client";
import type { SpotifyTrack } from "../../../lib/spotify/types";
import * as sessionModule from "../../../lib/session";
import type { GenerateResult, Intent, MatchSource } from "../../../lib/types";

const originalSession = { ...sessionModule };
const originalClient = { ...clientModule };
const originalInterpret = { ...interpretModule };
const originalSimilar = { ...similarModule };
const originalGenerate = { ...generateModule };

const SEED_ID = "A".repeat(22);
const RESULT_ID = "B".repeat(22);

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
  summary: "synthwave · rainy · drive · 1980–1989 · instrumental · mid energy",
};

function makeTrack(overrides: Partial<SpotifyTrack> = {}): SpotifyTrack {
  return {
    id: SEED_ID,
    name: "Midnight Drive",
    uri: `spotify:track:${SEED_ID}`,
    duration_ms: 214_000,
    explicit: false,
    artists: [
      { id: "artist-1", name: "Neon" },
      { id: "artist-2", name: "Glow" },
    ],
    album: {
      id: "album-1",
      name: "Midnight",
      release_date: "1986-07-14",
      images: [{ url: "https://img.example/cover", height: 640, width: 640 }],
    },
    external_urls: { spotify: `https://open.spotify.com/track/${SEED_ID}` },
    ...overrides,
  };
}

function jsonRequest(body: unknown): Request {
  return new Request("http://localhost/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const requireUserMock = mock(async () => ({ id: "user-1" }));
const getSpotifyAccessTokenMock = mock(async (userId: string) => {
  void userId;
  return "user-token";
});
const getTracksMock = mock(
  async (token: string, ids: readonly string[]): Promise<SpotifyTrack[]> => {
    void token;
    return ids.map((id) => makeTrack({ id, uri: `spotify:track:${id}` }));
  },
);
const interpretMock = mock(
  async (
    description: string,
    _deps?: unknown,
    _seeds?: readonly SpotifyTrack[],
  ): Promise<{ intent: Intent; engine: "llm" | "heuristic" }> => {
    void description;
    void _deps;
    void _seeds;
    return { intent: INTENT, engine: "heuristic" };
  },
);
const resolveMatchMock = mock(
  async (
    smart: boolean,
    input: SimilarInput,
  ): Promise<{ artists: string[]; source: MatchSource }> => {
    void input;
    return smart
      ? { artists: ["Slowdive", "Beach House"], source: "llm" }
      : { artists: [], source: "none" };
  },
);
const generateTracksMock = mock(async (options: GenerateOptions): Promise<GeneratedPlaylist> => {
  void options;
  return {
    tracks: [],
    stats: { queries: 0, candidates: 0, sourceTracks: 0, artistCap: 0, warnings: [] },
  };
});

mock.module("../../../lib/session", () => ({
  ...originalSession,
  requireUser: requireUserMock,
  getSpotifyAccessToken: getSpotifyAccessTokenMock,
}));
mock.module("../../../lib/spotify/client", () => ({
  ...originalClient,
  getTracks: getTracksMock,
}));
mock.module("../../../lib/music/interpret", () => ({
  ...originalInterpret,
  interpretDescription: interpretMock,
}));
mock.module("../../../lib/music/similar", () => ({
  ...originalSimilar,
  resolveMatch: resolveMatchMock,
}));
mock.module("../../../lib/music/generate", () => ({
  ...originalGenerate,
  generateTracks: generateTracksMock,
}));

// Dynamic import so the module mocks above are applied before the route loads.
const { POST } = await import("./route");

const originalFetch = globalThis.fetch;

afterAll(() => {
  mock.module("../../../lib/session", () => originalSession);
  mock.module("../../../lib/spotify/client", () => originalClient);
  mock.module("../../../lib/music/interpret", () => originalInterpret);
  mock.module("../../../lib/music/similar", () => originalSimilar);
  mock.module("../../../lib/music/generate", () => originalGenerate);
  mock.restore();
});

beforeEach(() => {
  requireUserMock.mockReset();
  requireUserMock.mockImplementation(async () => ({ id: "user-1" }));
  getSpotifyAccessTokenMock.mockReset();
  getSpotifyAccessTokenMock.mockImplementation(async () => "user-token");
  getTracksMock.mockReset();
  getTracksMock.mockImplementation(async (token: string, ids: readonly string[]) => {
    void token;
    return ids.map((id) => makeTrack({ id, uri: `spotify:track:${id}` }));
  });
  interpretMock.mockReset();
  interpretMock.mockImplementation(async () => ({ intent: INTENT, engine: "heuristic" }));
  resolveMatchMock.mockReset();
  resolveMatchMock.mockImplementation(async (smart: boolean) =>
    smart
      ? { artists: ["Slowdive", "Beach House"], source: "llm" }
      : { artists: [], source: "none" },
  );
  generateTracksMock.mockReset();
  generateTracksMock.mockImplementation(async () => ({
    tracks: [],
    stats: { queries: 0, candidates: 0, sourceTracks: 0, artistCap: 0, warnings: [] },
  }));
  globalThis.fetch = mock(async () => {
    throw new Error("tests must not call fetch");
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  mock.clearAllMocks();
});

describe("POST /api/generate", () => {
  test("rejects malformed JSON before auth or generation", async () => {
    const response = await POST(jsonRequest("{not json"));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Expected a JSON body" });
    expect(requireUserMock).not.toHaveBeenCalled();
    expect(interpretMock).not.toHaveBeenCalled();
  });

  test("rejects schema failures with field paths", async () => {
    const missing = await POST(jsonRequest({}));
    expect(missing.status).toBe(400);
    const missingBody = (await missing.json()) as { error: string };
    expect(missingBody.error.startsWith("description:")).toBe(true);

    const short = await POST(jsonRequest({ description: "no" }));
    expect(short.status).toBe(400);
    expect(await short.json()).toEqual({ error: "description: Describe the music first" });

    const badSeed = await POST(
      jsonRequest({ description: "rainy synthwave", seedIds: ["not-a-track-id"] }),
    );
    expect(badSeed.status).toBe(400);
    expect(await badSeed.json()).toEqual({ error: "seedIds.0: Invalid track id" });
    expect(requireUserMock).not.toHaveBeenCalled();
  });

  test("maps an unauthenticated session failure to 401", async () => {
    requireUserMock.mockImplementation(async () => {
      throw new HttpError(401, "Sign in with Spotify to continue");
    });

    const response = await POST(jsonRequest({ description: "rainy synthwave" }));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in with Spotify to continue" });
    expect(interpretMock).not.toHaveBeenCalled();
  });

  test("maps a missing Spotify link to 401", async () => {
    getSpotifyAccessTokenMock.mockImplementation(async () => {
      throw new HttpError(401, "Spotify account is not linked. Sign in again.");
    });

    const response = await POST(jsonRequest({ description: "rainy synthwave" }));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: "Spotify account is not linked. Sign in again.",
    });
  });

  const spotifyFailures: [number, number, string][] = [
    [401, 401, "Spotify session expired. Sign in again."],
    [403, 403, "Insufficient scope"],
    [404, 404, "Spotify resource not found"],
    [429, 429, "Rate limited"],
    [500, 502, "Spotify upstream failure"],
  ];

  for (const [upstreamStatus, expectedStatus, expectedMessage] of spotifyFailures) {
    test(`maps SpotifyError ${upstreamStatus} from seed lookup to ${expectedStatus}`, async () => {
      getTracksMock.mockImplementation(async () => {
        throw new clientModule.SpotifyError(upstreamStatus, expectedMessage);
      });

      const response = await POST(
        jsonRequest({ description: "rainy synthwave", seedIds: [SEED_ID] }),
      );

      expect(response.status).toBe(expectedStatus);
      expect(await response.json()).toEqual({ error: expectedMessage });
      expect(generateTracksMock).not.toHaveBeenCalled();
    });
  }

  test("defaults smart to true and returns match metadata and warnings", async () => {
    const warning = "Matching pool was short; returning fewer tracks.";
    generateTracksMock.mockImplementation(async () => ({
      tracks: [
        makeTrack({
          id: RESULT_ID,
          uri: `spotify:track:${RESULT_ID}`,
          explicit: true,
          album: {
            id: "album-2",
            name: "After Hours",
            release_date: "1998-02-03",
            images: [],
          },
        }),
      ],
      stats: { queries: 5, candidates: 22, sourceTracks: 1, artistCap: 2, warnings: [warning] },
    }));

    const response = await POST(jsonRequest({ description: "rainy synthwave, 80s only" }));

    expect(response.status).toBe(200);
    const body = (await response.json()) as GenerateResult;
    expect(body.match).toEqual({ mode: "smart", source: "llm", relatedArtists: 2 });
    expect(body.stats).toEqual({
      queries: 5,
      candidates: 22,
      sourceTracks: 1,
      artistCap: 2,
      warnings: [warning],
    });
    expect(body.engine).toBe("heuristic");
    expect(body.intent).toEqual(INTENT);
    expect(body.tracks).toEqual([
      {
        id: RESULT_ID,
        name: "Midnight Drive",
        artists: "Neon, Glow",
        artistIds: ["artist-1", "artist-2"],
        album: "After Hours",
        albumImage: null,
        durationMs: 214_000,
        explicit: true,
        year: 1998,
        url: `https://open.spotify.com/track/${SEED_ID}`,
        uri: `spotify:track:${RESULT_ID}`,
      },
    ]);

    expect(resolveMatchMock).toHaveBeenCalledTimes(1);
    const resolveCall = resolveMatchMock.mock.calls[0];
    expect(resolveCall?.[0]).toBe(true);
    expect(resolveCall?.[1].description).toBe("rainy synthwave, 80s only");
    expect(resolveCall?.[1].seeds).toEqual([]);

    expect(generateTracksMock).toHaveBeenCalledTimes(1);
    const generateOptions = generateTracksMock.mock.calls[0]?.[0];
    expect(generateOptions?.relatedArtists).toEqual(["Slowdive", "Beach House"]);
    expect(generateOptions?.limit).toBe(50);
    expect(generateOptions?.includeSeeds).toBe(true);
    expect(generateOptions?.seeds).toEqual([]);
    expect(typeof generateOptions?.source.search).toBe("function");
    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(getSpotifyAccessTokenMock).toHaveBeenCalledWith("user-1");
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test("smart false reports local mode and passes no related artists", async () => {
    const response = await POST(jsonRequest({ description: "rainy synthwave", smart: false }));

    expect(response.status).toBe(200);
    const body = (await response.json()) as GenerateResult;
    expect(body.match).toEqual({ mode: "local", source: "none", relatedArtists: 0 });
    expect(resolveMatchMock.mock.calls[0]?.[0]).toBe(false);
    const generateOptions = generateTracksMock.mock.calls[0]?.[0];
    expect(generateOptions?.relatedArtists).toEqual([]);
  });

  test("passes LLM interpretation engine through and fetches seed tracks with the token", async () => {
    interpretMock.mockImplementation(async () => ({
      intent: {
        ...INTENT,
        evidence: [{ label: "Neon Artist", kind: "seed", source: "picks" as const }],
      },
      engine: "llm",
    }));
    getTracksMock.mockImplementation(async (token: string, ids: readonly string[]) => {
      void token;
      return ids.map((id) => makeTrack({ id, uri: `spotify:track:${id}`, name: `Seed ${id}` }));
    });

    const response = await POST(
      jsonRequest({ description: "rainy synthwave", seedIds: [SEED_ID], limit: 25 }),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as GenerateResult;
    expect(body.engine).toBe("llm");
    expect(body.intent.evidence).toEqual([{ label: "Neon Artist", kind: "seed", source: "picks" }]);
    expect(getTracksMock).toHaveBeenCalledWith("user-token", [SEED_ID]);
    const interpretCall = interpretMock.mock.calls[0];
    expect(interpretCall?.[0]).toBe("rainy synthwave");
    expect(interpretCall?.[2]?.map((track) => track.id)).toEqual([SEED_ID]);
    const resolveCall = resolveMatchMock.mock.calls[0];
    expect(resolveCall?.[1].seeds.map((track) => track.id)).toEqual([SEED_ID]);
    const generateOptions = generateTracksMock.mock.calls[0]?.[0];
    expect(generateOptions?.seeds?.map((track) => track.id)).toEqual([SEED_ID]);
    expect(generateOptions?.limit).toBe(25);
  });
});
