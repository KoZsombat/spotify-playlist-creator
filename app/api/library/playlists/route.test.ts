import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { HttpError } from "../../../../lib/http";
import * as clientModule from "../../../../lib/spotify/client";
import type { SpotifyPage, SpotifyPlaylist } from "../../../../lib/spotify/types";
import * as sessionModule from "../../../../lib/session";

const originalSession = { ...sessionModule };
const originalClient = { ...clientModule };

function makePlaylist(overrides: Partial<SpotifyPlaylist> = {}): SpotifyPlaylist {
  return {
    id: "P".repeat(22),
    name: "Playlist",
    description: null,
    public: null,
    collaborative: false,
    owner: { id: "owner-other", display_name: "Other" },
    images: null,
    items: { total: 0 },
    ...overrides,
  };
}

const requireUserMock = mock(async () => ({ id: "me-1" }));
const getSpotifyAccessTokenMock = mock(async (userId: string) => {
  void userId;
  return "user-token";
});
const getMeMock = mock(async (token: string) => {
  void token;
  return { id: "me-1", display_name: "Me", images: [] };
});
const getMyPlaylistsMock = mock(
  async (
    token: string,
    options: { limit?: number; offset?: number } = {},
  ): Promise<SpotifyPage<SpotifyPlaylist>> => {
    void token;
    void options;
    return { items: [], total: 0, next: null, offset: 0, limit: 50 };
  },
);

mock.module("../../../../lib/session", () => ({
  ...originalSession,
  requireUser: requireUserMock,
  getSpotifyAccessToken: getSpotifyAccessTokenMock,
}));
mock.module("../../../../lib/spotify/client", () => ({
  ...originalClient,
  getMe: getMeMock,
  getMyPlaylists: getMyPlaylistsMock,
}));

// Dynamic import so the module mocks above are applied before the route loads.
const { GET } = await import("./route");

const originalFetch = globalThis.fetch;

afterAll(() => {
  mock.module("../../../../lib/session", () => originalSession);
  mock.module("../../../../lib/spotify/client", () => originalClient);
  mock.restore();
});

beforeEach(() => {
  requireUserMock.mockReset();
  requireUserMock.mockImplementation(async () => ({ id: "me-1" }));
  getSpotifyAccessTokenMock.mockReset();
  getSpotifyAccessTokenMock.mockImplementation(async () => "user-token");
  getMeMock.mockReset();
  getMeMock.mockImplementation(async () => ({ id: "me-1", display_name: "Me", images: [] }));
  getMyPlaylistsMock.mockReset();
  getMyPlaylistsMock.mockImplementation(async () => ({
    items: [],
    total: 0,
    next: null,
    offset: 0,
    limit: 50,
  }));
  globalThis.fetch = mock(async () => {
    throw new Error("tests must not call fetch");
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  mock.clearAllMocks();
});

describe("GET /api/library/playlists", () => {
  test("returns only owned or collaborative playlists as summaries", async () => {
    const owned = makePlaylist({
      id: "O".repeat(22),
      name: "Owned",
      description: "my list",
      public: true,
      collaborative: false,
      owner: { id: "me-1", display_name: "Me" },
      images: [{ url: "https://img.example/owned", height: null, width: null }],
      external_urls: { spotify: "https://open.spotify.com/playlist/owned" },
      items: { total: 12 },
    });
    const collaborative = makePlaylist({
      id: "C".repeat(22),
      name: "Collab",
      description: null,
      public: null,
      collaborative: true,
      owner: { id: "someone", display_name: "Someone" },
      images: null,
      items: null,
      tracks: { total: 7 },
    });
    const other = makePlaylist({
      id: "X".repeat(22),
      name: "Not Mine",
      owner: { id: "other", display_name: "Other" },
      collaborative: false,
    });

    getMyPlaylistsMock.mockImplementation(async () => ({
      items: [owned, collaborative, other],
      total: 3,
      next: null,
      offset: 0,
      limit: 50,
    }));

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      playlists: [
        {
          id: "O".repeat(22),
          name: "Owned",
          description: "my list",
          isPublic: true,
          collaborative: false,
          trackCount: 12,
          ownerName: "Me",
          image: "https://img.example/owned",
          url: "https://open.spotify.com/playlist/owned",
        },
        {
          id: "C".repeat(22),
          name: "Collab",
          description: "",
          isPublic: false,
          collaborative: true,
          trackCount: 7,
          ownerName: "Someone",
          image: null,
          url: `https://open.spotify.com/playlist/${"C".repeat(22)}`,
        },
      ],
      total: 2,
    });
    expect(getMeMock).toHaveBeenCalledWith("user-token");
    expect(getMyPlaylistsMock).toHaveBeenCalledWith("user-token", { limit: 50 });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test("returns 401 when the user is not signed in", async () => {
    requireUserMock.mockImplementation(async () => {
      throw new HttpError(401, "Sign in with Spotify to continue");
    });

    const response = await GET();

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in with Spotify to continue" });
    expect(getMeMock).not.toHaveBeenCalled();
  });

  test("returns 401 when the Spotify account is not linked", async () => {
    getSpotifyAccessTokenMock.mockImplementation(async () => {
      throw new HttpError(401, "Spotify account is not linked. Sign in again.");
    });

    const response = await GET();

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: "Spotify account is not linked. Sign in again.",
    });
  });

  const spotifyFailures: [number, number, string][] = [
    [401, 401, "Spotify session expired. Sign in again."],
    [403, 403, "Insufficient scope"],
    [429, 429, "Rate limited"],
    [500, 502, "Spotify upstream failure"],
  ];

  for (const [upstreamStatus, expectedStatus, expectedMessage] of spotifyFailures) {
    test(`maps SpotifyError ${upstreamStatus} from getMe to ${expectedStatus}`, async () => {
      getMeMock.mockImplementation(async () => {
        throw new clientModule.SpotifyError(upstreamStatus, expectedMessage);
      });

      const response = await GET();

      expect(response.status).toBe(expectedStatus);
      expect(await response.json()).toEqual({ error: expectedMessage });
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });
  }

  test("maps a SpotifyError from the playlist page to the HTTP error", async () => {
    getMyPlaylistsMock.mockImplementation(async () => {
      throw new clientModule.SpotifyError(404, "Not found");
    });

    const response = await GET();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Spotify resource not found" });
  });

  test("maps an unexpected error to 500 and logs it", async () => {
    getMeMock.mockImplementation(async () => {
      throw new Error("unexpected boom");
    });
    const originalError = console.error;
    const spy = mock(() => {});
    console.error = spy as unknown as typeof console.error;
    try {
      const response = await GET();

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: "unexpected boom" });
      expect(spy).toHaveBeenCalledWith("[api]", expect.any(Error));
    } finally {
      console.error = originalError;
    }
  });
});
