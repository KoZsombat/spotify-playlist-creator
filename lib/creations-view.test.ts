import { describe, expect, test } from "bun:test";
import type { CreationRow } from "./creations";
import { fallbackCreatedPlaylists, reconcileCreatedPlaylists } from "./creations-view";
import type { SpotifyPlaylist } from "./spotify/types";

function makeCreation(overrides: Partial<CreationRow> = {}): CreationRow {
  return {
    id: "creation-1",
    spotifyPlaylistId: "P".repeat(22),
    title: "old title",
    description: "old description",
    visibility: "private",
    trackCount: 199,
    createdAt: "2026-11-21T00:00:00.000Z",
    ...overrides,
  };
}

function makePlaylist(overrides: Partial<SpotifyPlaylist> = {}): SpotifyPlaylist {
  return {
    id: "P".repeat(22),
    name: "chill",
    description: "live description",
    public: true,
    collaborative: false,
    owner: { id: "me-1", display_name: "Zsombor" },
    images: [{ url: "https://img.example/cover", height: null, width: null }],
    external_urls: { spotify: "https://open.spotify.com/playlist/live" },
    items: { total: 200 },
    ...overrides,
  };
}

describe("reconcileCreatedPlaylists", () => {
  test("uses live Spotify properties and hides creations missing from the accessible library", () => {
    const live = makePlaylist();
    const deleted = makeCreation({
      id: "creation-deleted",
      spotifyPlaylistId: "D".repeat(22),
      title: "deleted",
    });

    const views = reconcileCreatedPlaylists([makeCreation(), deleted], [live]);

    expect(views).toHaveLength(1);
    expect(views[0]).toEqual({
      id: "creation-1",
      spotifyPlaylistId: live.id,
      createdAt: "2026-11-21T00:00:00.000Z",
      playlist: {
        id: live.id,
        name: "chill",
        description: "live description",
        isPublic: true,
        collaborative: false,
        trackCount: 200,
        ownerName: "Zsombor",
        image: "https://img.example/cover",
        url: "https://open.spotify.com/playlist/live",
      },
    });
  });

  test("collapses duplicate local rows for the same Spotify playlist", () => {
    const views = reconcileCreatedPlaylists(
      [
        makeCreation({ id: "newest", createdAt: "2026-12-21T00:00:00.000Z" }),
        makeCreation({ id: "older", createdAt: "2026-11-21T00:00:00.000Z" }),
      ],
      [makePlaylist()],
    );

    expect(views).toHaveLength(1);
    expect(views[0]?.id).toBe("newest");
  });

  test("fallback keeps local properties and deduplicates when Spotify is unavailable", () => {
    const views = fallbackCreatedPlaylists([
      makeCreation({ id: "newest", title: "chill" }),
      makeCreation({ id: "older", title: "older duplicate" }),
    ]);

    expect(views).toHaveLength(1);
    expect(views[0]?.playlist).toMatchObject({
      name: "chill",
      isPublic: false,
      trackCount: 199,
      image: null,
    });
  });
});
