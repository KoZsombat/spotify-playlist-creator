import { describe, expect, test } from "bun:test";
import type { SpotifyPlaylist } from "./types";
import { accessiblePlaylists } from "./access";

function makePlaylist(id: string, ownerId: string, collaborative = false): SpotifyPlaylist {
  return {
    id,
    name: id,
    description: null,
    public: null,
    collaborative,
    owner: { id: ownerId, display_name: ownerId },
    images: null,
  };
}

describe("accessiblePlaylists", () => {
  test("keeps owned and collaborative playlists and hides followed-only ones", () => {
    const playlists = [
      makePlaylist("owned", "me"),
      makePlaylist("collab", "other", true),
      makePlaylist("followed", "other"),
    ];

    expect(accessiblePlaylists(playlists, "me").map((playlist) => playlist.id)).toEqual([
      "owned",
      "collab",
    ]);
  });
});
