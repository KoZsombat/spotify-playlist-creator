import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import * as creationsModule from "../../../lib/creations";
import type { CreationRow } from "../../../lib/creations";
import { HttpError } from "../../../lib/http";
import * as clientModule from "../../../lib/spotify/client";
import type { SpotifyPlaylist } from "../../../lib/spotify/types";
import * as sessionModule from "../../../lib/session";

const originalSession = { ...sessionModule };
const originalClient = { ...clientModule };
const originalCreations = { ...creationsModule };

const PLAYLIST_ID = "P".repeat(22);
const TRACK_A = "A".repeat(22);
const TRACK_B = "B".repeat(22);

function makePlaylist(overrides: Partial<SpotifyPlaylist> = {}): SpotifyPlaylist {
  return {
    id: PLAYLIST_ID,
    name: "Road Trip",
    description: "synthwave drive",
    public: false,
    collaborative: false,
    owner: { id: "owner-1", display_name: "Owner" },
    images: [{ url: "https://img.example/playlist", height: null, width: null }],
    external_urls: { spotify: "https://open.spotify.com/playlist/custom" },
    items: { total: 5 },
    ...overrides,
  };
}

function jsonRequest(body: unknown): Request {
  return new Request("http://localhost/api/playlists", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const requireUserMock = mock(async () => ({ id: "user-1" }));
type CreatePlaylistInput = {
  name: string;
  description?: string;
  isPublic?: boolean;
  collaborative?: boolean;
};
type InsertCreationInput = Parameters<typeof creationsModule.insertCreation>[0];
type UpdateCreationMetaInput = Parameters<typeof creationsModule.updateCreationMeta>[2];

const getSpotifyAccessTokenMock = mock(async (userId: string) => {
  void userId;
  return "user-token";
});
const listCreationsMock = mock(async (userId: string): Promise<CreationRow[]> => {
  void userId;
  return [];
});
const insertCreationMock = mock(async (input: InsertCreationInput) => {
  void input;
});
const updateCreationMetaMock = mock(
  async (userId: string, playlistId: string, input: UpdateCreationMetaInput) => {
    void userId;
    void playlistId;
    void input;
  },
);
const createPlaylistMock = mock(
  async (token: string, input: CreatePlaylistInput): Promise<SpotifyPlaylist> => {
    void token;
    return makePlaylist({
      name: input.name,
      description: input.description ?? "",
      public: input.isPublic ?? false,
      collaborative: input.collaborative ?? false,
    });
  },
);
const addPlaylistItemsMock = mock(
  async (token: string, playlistId: string, uris: readonly string[]): Promise<string | null> => {
    void token;
    void playlistId;
    void uris;
    return "snapshot-1";
  },
);
const getPlaylistMock = mock(
  async (token: string, playlistId: string): Promise<SpotifyPlaylist> => {
    void token;
    void playlistId;
    return makePlaylist();
  },
);

mock.module("../../../lib/session", () => ({
  ...originalSession,
  requireUser: requireUserMock,
  getSpotifyAccessToken: getSpotifyAccessTokenMock,
}));
mock.module("../../../lib/spotify/client", () => ({
  ...originalClient,
  createPlaylist: createPlaylistMock,
  addPlaylistItems: addPlaylistItemsMock,
  getPlaylist: getPlaylistMock,
}));
mock.module("../../../lib/creations", () => ({
  ...originalCreations,
  listCreations: listCreationsMock,
  insertCreation: insertCreationMock,
  updateCreationMeta: updateCreationMetaMock,
}));

// Dynamic import so the module mocks above are applied before the route loads.
const { GET, POST } = await import("./route");

const originalFetch = globalThis.fetch;

afterAll(() => {
  mock.module("../../../lib/session", () => originalSession);
  mock.module("../../../lib/spotify/client", () => originalClient);
  mock.module("../../../lib/creations", () => originalCreations);
  mock.restore();
});

beforeEach(() => {
  requireUserMock.mockReset();
  requireUserMock.mockImplementation(async () => ({ id: "user-1" }));
  getSpotifyAccessTokenMock.mockReset();
  getSpotifyAccessTokenMock.mockImplementation(async () => "user-token");
  listCreationsMock.mockReset();
  listCreationsMock.mockImplementation(async () => []);
  insertCreationMock.mockReset();
  insertCreationMock.mockImplementation(async () => {});
  updateCreationMetaMock.mockReset();
  updateCreationMetaMock.mockImplementation(async () => {});
  createPlaylistMock.mockReset();
  createPlaylistMock.mockImplementation(async (token: string, input: CreatePlaylistInput) => {
    void token;
    return makePlaylist({
      name: input.name,
      description: input.description ?? "",
      public: input.isPublic ?? false,
      collaborative: input.collaborative ?? false,
    });
  });
  addPlaylistItemsMock.mockReset();
  addPlaylistItemsMock.mockImplementation(async () => "snapshot-1");
  getPlaylistMock.mockReset();
  getPlaylistMock.mockImplementation(async () => makePlaylist());
  globalThis.fetch = mock(async () => {
    throw new Error("tests must not call fetch");
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  mock.clearAllMocks();
});

describe("GET /api/playlists", () => {
  test("returns the signed-in user's creations", async () => {
    const creations: CreationRow[] = [
      {
        id: "creation-1",
        spotifyPlaylistId: PLAYLIST_ID,
        title: "Road Trip",
        description: "synthwave drive",
        visibility: "private",
        trackCount: 5,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ];
    listCreationsMock.mockImplementation(async () => creations);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ creations });
    expect(listCreationsMock).toHaveBeenCalledWith("user-1");
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test("returns 401 when the user is not signed in", async () => {
    requireUserMock.mockImplementation(async () => {
      throw new HttpError(401, "Sign in with Spotify to continue");
    });

    const response = await GET();

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in with Spotify to continue" });
    expect(listCreationsMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/playlists validation", () => {
  test("rejects malformed JSON", async () => {
    const response = await POST(jsonRequest("{not json"));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Expected a JSON body" });
    expect(requireUserMock).not.toHaveBeenCalled();
  });

  test("rejects a missing or blank name", async () => {
    const missing = await POST(jsonRequest({ trackIds: [TRACK_A] }));
    expect(missing.status).toBe(400);
    const missingBody = (await missing.json()) as { error: string };
    expect(missingBody.error.startsWith("name:")).toBe(true);

    const blank = await POST(jsonRequest({ name: "   ", trackIds: [TRACK_A] }));
    expect(blank.status).toBe(400);
    expect(await blank.json()).toEqual({ error: "name: Name the playlist" });

    const tooLong = await POST(jsonRequest({ name: "x".repeat(101), trackIds: [TRACK_A] }));
    expect(tooLong.status).toBe(400);
    const tooLongBody = (await tooLong.json()) as { error: string };
    expect(tooLongBody.error.startsWith("name:")).toBe(true);
    expect(requireUserMock).not.toHaveBeenCalled();
  });

  test("rejects empty, invalid, or excessive trackIds", async () => {
    const empty = await POST(jsonRequest({ name: "Road Trip", trackIds: [] }));
    expect(empty.status).toBe(400);
    const emptyBody = (await empty.json()) as { error: string };
    expect(emptyBody.error.startsWith("trackIds:")).toBe(true);

    const invalid = await POST(jsonRequest({ name: "Road Trip", trackIds: ["bad-id"] }));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: "trackIds.0: Invalid track id" });

    const tooMany = await POST(
      jsonRequest({
        name: "Road Trip",
        trackIds: Array.from({ length: 201 }, (_, index) => String(index).padStart(22, "0")),
      }),
    );
    expect(tooMany.status).toBe(400);
    const tooManyBody = (await tooMany.json()) as { error: string };
    expect(tooManyBody.error.startsWith("trackIds:")).toBe(true);
    expect(requireUserMock).not.toHaveBeenCalled();
  });

  test("rejects an invalid appendTo playlist id", async () => {
    const response = await POST(
      jsonRequest({ name: "Road Trip", trackIds: [TRACK_A], appendTo: "bad-id" }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "appendTo: Invalid playlist id" });
  });
});

describe("POST /api/playlists create path", () => {
  test("returns 401 when the user is not signed in", async () => {
    requireUserMock.mockImplementation(async () => {
      throw new HttpError(401, "Sign in with Spotify to continue");
    });

    const response = await POST(jsonRequest({ name: "Road Trip", trackIds: [TRACK_A] }));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in with Spotify to continue" });
    expect(createPlaylistMock).not.toHaveBeenCalled();
  });

  test("creates a private playlist, adds tracks, and records the creation", async () => {
    const response = await POST(jsonRequest({ name: "Road Trip", trackIds: [TRACK_A, TRACK_B] }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      playlist: {
        id: PLAYLIST_ID,
        name: "Road Trip",
        description: "",
        isPublic: false,
        collaborative: false,
        trackCount: 5,
        ownerName: "Owner",
        image: "https://img.example/playlist",
        url: "https://open.spotify.com/playlist/custom",
      },
      appended: 2,
      warning: null,
    });
    expect(createPlaylistMock).toHaveBeenCalledWith("user-token", {
      name: "Road Trip",
      description: "",
      isPublic: false,
      collaborative: false,
    });
    expect(addPlaylistItemsMock).toHaveBeenCalledWith("user-token", PLAYLIST_ID, [
      `spotify:track:${TRACK_A}`,
      `spotify:track:${TRACK_B}`,
    ]);
    expect(insertCreationMock).toHaveBeenCalledWith({
      userId: "user-1",
      spotifyPlaylistId: PLAYLIST_ID,
      title: "Road Trip",
      description: "",
      visibility: "private",
      trackCount: 2,
      intent: null,
    });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test("forces a collaborative playlist private and trims public metadata", async () => {
    const intent = { genres: ["synthwave"] };
    const response = await POST(
      jsonRequest({
        name: "  Collab Mix  ",
        description: "  synthwave drive  ",
        isPublic: true,
        collaborative: true,
        trackIds: [TRACK_A],
        intent,
      }),
    );

    expect(response.status).toBe(200);
    expect(createPlaylistMock).toHaveBeenCalledWith("user-token", {
      name: "Collab Mix",
      description: "synthwave drive",
      isPublic: false,
      collaborative: true,
    });
    expect(insertCreationMock).toHaveBeenCalledWith({
      userId: "user-1",
      spotifyPlaylistId: PLAYLIST_ID,
      title: "Collab Mix",
      description: "synthwave drive",
      visibility: "private",
      trackCount: 1,
      intent,
    });
  });

  test("marks a public playlist public in the creation record", async () => {
    const response = await POST(
      jsonRequest({
        name: "Public Mix",
        isPublic: true,
        trackIds: [TRACK_A],
      }),
    );

    expect(response.status).toBe(200);
    expect(createPlaylistMock).toHaveBeenCalledWith("user-token", {
      name: "Public Mix",
      description: "",
      isPublic: true,
      collaborative: false,
    });
    expect(insertCreationMock.mock.calls[0]?.[0]?.visibility).toBe("public");
  });

  test("returns the playlist with a warning and zero count when adding tracks fails", async () => {
    addPlaylistItemsMock.mockImplementation(async () => {
      throw new Error("add exploded");
    });

    const response = await POST(jsonRequest({ name: "Road Trip", trackIds: [TRACK_A] }));

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      playlist: { id: string };
      appended: number;
      warning: string | null;
    };
    expect(body.playlist.id).toBe(PLAYLIST_ID);
    expect(body.appended).toBe(0);
    expect(body.warning).toBe("Playlist created but adding tracks failed: add exploded");
    expect(insertCreationMock.mock.calls[0]?.[0]?.trackCount).toBe(0);
  });
});

describe("POST /api/playlists append path", () => {
  test("appends tracks to an existing playlist and updates its track count", async () => {
    getPlaylistMock.mockImplementation(async () =>
      makePlaylist({
        id: PLAYLIST_ID,
        name: "Road Trip",
        items: null,
        tracks: { total: 3 },
      }),
    );

    const response = await POST(
      jsonRequest({
        name: "Road Trip",
        trackIds: [TRACK_A, TRACK_B],
        appendTo: PLAYLIST_ID,
      }),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      playlist: { id: string; trackCount: number; name: string };
      appended: number;
      warning: string | null;
    };
    expect(body.playlist.id).toBe(PLAYLIST_ID);
    expect(body.playlist.name).toBe("Road Trip");
    expect(body.playlist.trackCount).toBe(3);
    expect(body.appended).toBe(2);
    expect(body.warning).toBeNull();
    expect(getPlaylistMock).toHaveBeenCalledWith("user-token", PLAYLIST_ID);
    expect(addPlaylistItemsMock).toHaveBeenCalledWith("user-token", PLAYLIST_ID, [
      `spotify:track:${TRACK_A}`,
      `spotify:track:${TRACK_B}`,
    ]);
    expect(updateCreationMetaMock).toHaveBeenCalledWith("user-1", PLAYLIST_ID, {
      trackCount: 5,
    });
    expect(createPlaylistMock).not.toHaveBeenCalled();
    expect(insertCreationMock).not.toHaveBeenCalled();
  });

  test("maps a missing playlist to 404 and does not add tracks", async () => {
    getPlaylistMock.mockImplementation(async () => {
      throw new clientModule.SpotifyError(404, "Not found");
    });

    const response = await POST(
      jsonRequest({ name: "Road Trip", trackIds: [TRACK_A], appendTo: PLAYLIST_ID }),
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Spotify resource not found" });
    expect(addPlaylistItemsMock).not.toHaveBeenCalled();
    expect(updateCreationMetaMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/playlists error mapping", () => {
  const spotifyFailures: [number, number, string][] = [
    [401, 401, "Spotify session expired. Sign in again."],
    [403, 403, "Insufficient scope"],
    [500, 502, "Spotify upstream failure"],
  ];

  for (const [upstreamStatus, expectedStatus, expectedMessage] of spotifyFailures) {
    test(`maps SpotifyError ${upstreamStatus} from createPlaylist to ${expectedStatus}`, async () => {
      createPlaylistMock.mockImplementation(async () => {
        throw new clientModule.SpotifyError(upstreamStatus, expectedMessage);
      });

      const response = await POST(jsonRequest({ name: "Road Trip", trackIds: [TRACK_A] }));

      expect(response.status).toBe(expectedStatus);
      expect(await response.json()).toEqual({ error: expectedMessage });
      expect(insertCreationMock).not.toHaveBeenCalled();
    });
  }

  test("maps a missing Spotify link to 401", async () => {
    getSpotifyAccessTokenMock.mockImplementation(async () => {
      throw new HttpError(401, "Spotify account is not linked. Sign in again.");
    });

    const response = await POST(jsonRequest({ name: "Road Trip", trackIds: [TRACK_A] }));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: "Spotify account is not linked. Sign in again.",
    });
  });

  test("maps an unexpected error to 500 and logs it", async () => {
    createPlaylistMock.mockImplementation(async () => {
      throw new Error("unexpected boom");
    });
    const originalError = console.error;
    const spy = mock(() => {});
    console.error = spy as unknown as typeof console.error;
    try {
      const response = await POST(jsonRequest({ name: "Road Trip", trackIds: [TRACK_A] }));

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: "unexpected boom" });
      expect(spy).toHaveBeenCalledWith("[api]", expect.any(Error));
    } finally {
      console.error = originalError;
    }
  });
});
