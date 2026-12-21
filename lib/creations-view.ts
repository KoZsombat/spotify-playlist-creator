import type { CreationRow } from "./creations";
import { toPlaylistSummary } from "./spotify/dto";
import type { SpotifyPlaylist } from "./spotify/types";
import type { PlaylistSummaryDTO } from "./types";

export type CreatedPlaylistView = {
  id: string;
  spotifyPlaylistId: string;
  createdAt: string;
  playlist: PlaylistSummaryDTO;
};

function localSummary(row: CreationRow): PlaylistSummaryDTO {
  return {
    id: row.spotifyPlaylistId,
    name: row.title,
    description: row.description,
    isPublic: row.visibility === "public",
    collaborative: false,
    trackCount: row.trackCount,
    ownerName: "",
    image: null,
    url: `https://open.spotify.com/playlist/${row.spotifyPlaylistId}`,
  };
}

function uniqueCreations(creations: readonly CreationRow[]): CreationRow[] {
  const seen = new Set<string>();
  const unique: CreationRow[] = [];
  for (const creation of creations) {
    if (seen.has(creation.spotifyPlaylistId)) continue;
    seen.add(creation.spotifyPlaylistId);
    unique.push(creation);
  }
  return unique;
}

/**
 * Matches local creation rows to the live accessible Spotify library so
 * deleted or inaccessible playlists disappear and metadata stays in sync.
 * Duplicate local rows for the same playlist collapse to the newest row.
 */
export function reconcileCreatedPlaylists(
  creations: readonly CreationRow[],
  library: readonly SpotifyPlaylist[],
): CreatedPlaylistView[] {
  const byId = new Map(library.map((playlist) => [playlist.id, playlist]));
  const views: CreatedPlaylistView[] = [];

  for (const creation of uniqueCreations(creations)) {
    const playlist = byId.get(creation.spotifyPlaylistId);
    if (!playlist) continue;
    views.push({
      id: creation.id,
      spotifyPlaylistId: creation.spotifyPlaylistId,
      createdAt: creation.createdAt,
      playlist: toPlaylistSummary(playlist),
    });
  }

  return views;
}

/** Local fallback used only when the live Spotify library cannot be loaded. */
export function fallbackCreatedPlaylists(creations: readonly CreationRow[]): CreatedPlaylistView[] {
  return uniqueCreations(creations).map((creation) => ({
    id: creation.id,
    spotifyPlaylistId: creation.spotifyPlaylistId,
    createdAt: creation.createdAt,
    playlist: localSummary(creation),
  }));
}
