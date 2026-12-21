import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { HttpError } from "../../../lib/http";
import * as interpretModule from "../../../lib/music/interpret";
import * as clientModule from "../../../lib/spotify/client";
import type { SpotifyTrack } from "../../../lib/spotify/types";
import * as sessionModule from "../../../lib/session";
import type { Intent } from "../../../lib/types";

const originalSession = { ...sessionModule };
const originalClient = { ...clientModule };
const originalInterpret = { ...interpretModule };

const SEED_ID = "A".repeat(22);
const SEED_ID_TWO = "B".repeat(22);

function makeTrack(id: string): SpotifyTrack {
  return {
    id,
    name: "Chill Lo-fi Beats",
    uri: `spotify:track:${id}`,
    duration_ms: 180_000,
    explicit: false,
    artists: [{ id: "artist-1", name: "Neon Artist" }],
    album: { id: "album-1", name: "Study Rainy", images: [] },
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
    summary: "broad mix",
    ...overrides,
  };
}

function jsonRequest(body: unknown): Request {
  return new Request("http://localhost/api/interpret", {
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
    return ids.map(makeTrack);
  },
);
const interpretMock = mock(
  async (
    description: string,
    _deps?: unknown,
    seeds: readonly SpotifyTrack[] = [],
  ): Promise<{ intent: Intent; engine: "llm" | "heuristic" }> => {
    void description;
    if (seeds.length === 0) return { intent: makeIntent(), engine: "heuristic" };
    return {
      intent: makeIntent({
        genres: ["lo-fi"],
        evidence: [{ label: "Neon Artist", kind: "seed", source: "picks" }],
      }),
      engine: "heuristic",
    };
  },
);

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

// Dynamic import so the module mocks above are applied before the route loads.
const { POST } = await import("./route");

afterAll(() => {
  mock.module("../../../lib/session", () => originalSession);
  mock.module("../../../lib/spotify/client", () => originalClient);
  mock.module("../../../lib/music/interpret", () => originalInterpret);
  mock.restore();
});

beforeEach(() => {
  requireUserMock.mockReset();
  requireUserMock.mockImplementation(async () => ({ id: "user-1" }));
  getSpotifyAccessTokenMock.mockReset();
  getSpotifyAccessTokenMock.mockImplementation(async () => "user-token");
  getTracksMock.mockReset();
  getTracksMock.mockImplementation(async (_token: string, ids: readonly string[]) =>
    ids.map(makeTrack),
  );
  interpretMock.mockReset();
  interpretMock.mockImplementation(
    async (_description: string, _deps?: unknown, seeds: readonly SpotifyTrack[] = []) => {
      if (seeds.length === 0) return { intent: makeIntent(), engine: "heuristic" };
      return {
        intent: makeIntent({
          genres: ["lo-fi"],
          evidence: [{ label: "Neon Artist", kind: "seed", source: "picks" }],
        }),
        engine: "heuristic",
      };
    },
  );
});

afterEach(() => {
  mock.clearAllMocks();
});

describe("POST /api/interpret", () => {
  test("rejects malformed seed ids before auth or interpretation", async () => {
    const response = await POST(
      jsonRequest({ description: "rainy synthwave", seedIds: ["not-a-track-id"] }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "seedIds.0: Invalid track id" });
    expect(requireUserMock).not.toHaveBeenCalled();
    expect(interpretMock).not.toHaveBeenCalled();
  });

  test("interprets without fetching Spotify tracks when no seed ids are sent", async () => {
    const response = await POST(jsonRequest({ description: "rainy synthwave" }));

    expect(response.status).toBe(200);
    expect(getSpotifyAccessTokenMock).not.toHaveBeenCalled();
    expect(getTracksMock).not.toHaveBeenCalled();
    expect(interpretMock).toHaveBeenCalledTimes(1);
    const call = interpretMock.mock.calls[0];
    expect(call?.[0]).toBe("rainy synthwave");
    expect(call?.[2]).toEqual([]);
  });

  test("fetches seeds with the user token and returns pick-derived tags", async () => {
    const response = await POST(
      jsonRequest({ description: "late night coding", seedIds: [SEED_ID, SEED_ID_TWO] }),
    );

    expect(response.status).toBe(200);
    expect(getSpotifyAccessTokenMock).toHaveBeenCalledWith("user-1");
    expect(getTracksMock).toHaveBeenCalledWith("user-token", [SEED_ID, SEED_ID_TWO]);
    const call = interpretMock.mock.calls[0];
    expect(call?.[2]?.map((track: { id: string }) => track.id)).toEqual([SEED_ID, SEED_ID_TWO]);
    const body = (await response.json()) as { intent: Intent };
    expect(body.intent.evidence).toEqual([{ label: "Neon Artist", kind: "seed", source: "picks" }]);
  });

  test("maps Spotify errors to HTTP errors", async () => {
    getTracksMock.mockImplementation(async () => {
      throw new clientModule.SpotifyError(403, "forbidden");
    });

    const response = await POST(
      jsonRequest({ description: "late night coding", seedIds: [SEED_ID] }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "forbidden" });
    expect(interpretMock).not.toHaveBeenCalled();
  });

  test("maps an unauthenticated session failure to 401", async () => {
    requireUserMock.mockImplementation(async () => {
      throw new HttpError(401, "Sign in with Spotify to continue");
    });

    const response = await POST(jsonRequest({ description: "rainy synthwave" }));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in with Spotify to continue" });
  });
});
