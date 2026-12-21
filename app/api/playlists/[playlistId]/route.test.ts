import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import * as creationsModule from "../../../../lib/creations";
import * as clientModule from "../../../../lib/spotify/client";
import * as sessionModule from "../../../../lib/session";

const originalSession = { ...sessionModule };
const originalClient = { ...clientModule };
const originalCreations = { ...creationsModule };

const PLAYLIST_ID = "P".repeat(22);

const requireUserMock = mock(async () => ({ id: "user-1" }));
const getSpotifyAccessTokenMock = mock(async (userId: string) => {
  void userId;
  return "user-token";
});
const unfollowPlaylistMock = mock(async (token: string, playlistId: string) => {
  void token;
  void playlistId;
});
const deleteCreationMock = mock(async (userId: string, playlistId: string) => {
  void userId;
  void playlistId;
});

mock.module("../../../../lib/session", () => ({
  ...originalSession,
  requireUser: requireUserMock,
  getSpotifyAccessToken: getSpotifyAccessTokenMock,
}));
mock.module("../../../../lib/spotify/client", () => ({
  ...originalClient,
  unfollowPlaylist: unfollowPlaylistMock,
}));
mock.module("../../../../lib/creations", () => ({
  ...originalCreations,
  deleteCreation: deleteCreationMock,
}));

// Dynamic import so the module mocks above are applied before the route loads.
const { DELETE } = await import("./route");

afterAll(() => {
  mock.module("../../../../lib/session", () => originalSession);
  mock.module("../../../../lib/spotify/client", () => originalClient);
  mock.module("../../../../lib/creations", () => originalCreations);
  mock.restore();
});

beforeEach(() => {
  requireUserMock.mockReset();
  requireUserMock.mockImplementation(async () => ({ id: "user-1" }));
  getSpotifyAccessTokenMock.mockReset();
  getSpotifyAccessTokenMock.mockImplementation(async () => "user-token");
  unfollowPlaylistMock.mockReset();
  unfollowPlaylistMock.mockImplementation(async () => {});
  deleteCreationMock.mockReset();
  deleteCreationMock.mockImplementation(async () => {});
});

afterEach(() => {
  mock.clearAllMocks();
});

describe("DELETE /api/playlists/[playlistId]", () => {
  test("unfollows on Spotify and deletes the local creation row", async () => {
    const response = await DELETE(
      new Request("http://localhost/api/playlists/x", { method: "DELETE" }),
      {
        params: Promise.resolve({ playlistId: PLAYLIST_ID }),
      },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(unfollowPlaylistMock).toHaveBeenCalledWith("user-token", PLAYLIST_ID);
    expect(deleteCreationMock).toHaveBeenCalledWith("user-1", PLAYLIST_ID);
  });

  test("does not delete the local row when the Spotify unfollow fails", async () => {
    unfollowPlaylistMock.mockImplementation(async () => {
      throw new clientModule.SpotifyError(403, "forbidden");
    });

    const response = await DELETE(
      new Request("http://localhost/api/playlists/x", { method: "DELETE" }),
      {
        params: Promise.resolve({ playlistId: PLAYLIST_ID }),
      },
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "forbidden" });
    expect(deleteCreationMock).not.toHaveBeenCalled();
  });
});
