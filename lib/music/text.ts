import type { SpotifyTrack } from "../spotify/types";

export const normalizeName = (value: string) =>
  value.normalize("NFKD").toLowerCase().replace(/\s+/g, " ").trim();

/** Distinct primary artist names in first-seen order. */
export function uniquePrimaryArtistNames(
  tracks: readonly SpotifyTrack[],
  limit = Number.POSITIVE_INFINITY,
): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const track of tracks) {
    const name = track.artists[0]?.name?.trim() ?? "";
    const key = normalizeName(name);
    if (!key || seen.has(key) || names.length >= limit) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}
