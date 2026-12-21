import type { SpotifyPlaylist } from "./types";

/**
 * Playlist contents are only readable for playlists the user owns or
 * collaborates on; followed-only playlists would open into an unavailable
 * detail page, so keep them out of the library list and seed sources.
 */
export function accessiblePlaylists<T extends Pick<SpotifyPlaylist, "owner" | "collaborative">>(
  playlists: readonly T[],
  userId: string,
): T[] {
  return playlists.filter((playlist) => playlist.owner.id === userId || playlist.collaborative);
}
