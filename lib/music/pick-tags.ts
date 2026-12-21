import type { SpotifyTrack } from "../spotify/types";
import type { Intent } from "../types";
import { interpretHeuristic, summarizeIntent } from "./intent";
import { uniquePrimaryArtistNames } from "./text";

const MAX_PICK_ARTIST_TAGS = 8;

export type PickTagSet = {
  artists: string[];
  genres: string[];
  moods: string[];
  occasions: string[];
  keywords: string[];
};

function unionTags(current: readonly string[], additions: readonly string[]): string[] {
  const seen = new Set(current.map((value) => value.toLowerCase()));
  const merged = [...current];
  for (const raw of additions) {
    const value = raw.trim().replace(/\s+/g, " ");
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(value);
  }
  return merged;
}

/**
 * Deterministic pick analysis used without an LLM key and as the baseline
 * before any LLM refinement: picked primary artists plus lexicon matches
 * found in track, album and artist text.
 */
export function localPickTags(seeds: readonly SpotifyTrack[]): PickTagSet {
  if (seeds.length === 0) {
    return { artists: [], genres: [], moods: [], occasions: [], keywords: [] };
  }

  const artists = uniquePrimaryArtistNames(seeds, MAX_PICK_ARTIST_TAGS);
  const text = seeds
    .map((track) =>
      [track.name, track.album.name, ...track.artists.map((artist) => artist.name)].join(" "),
    )
    .join(" ");
  const parsed = interpretHeuristic(text);

  return {
    artists,
    genres: parsed.genres,
    moods: parsed.moods,
    occasions: parsed.occasions,
    keywords: [],
  };
}

/**
 * Merges pick-derived tags into an intent. Tags already present in the brief
 * stay where they are; only new labels become "From your picks" evidence.
 */
export function applyPickTags(intent: Intent, tags: Partial<PickTagSet>): Intent {
  const known = new Set(intent.evidence.map((item) => item.label.toLowerCase()));
  const additions: Intent["evidence"] = [];
  const add = (label: string, kind: string) => {
    const value = label.trim().replace(/\s+/g, " ");
    if (!value) return;
    const key = value.toLowerCase();
    if (known.has(key)) return;
    known.add(key);
    additions.push({ label: value, kind, source: "picks" });
  };

  for (const artist of tags.artists ?? []) add(artist, "seed");
  for (const genre of tags.genres ?? []) add(genre, "genre");
  for (const mood of tags.moods ?? []) add(mood, "mood");
  for (const occasion of tags.occasions ?? []) add(occasion, "occasion");
  for (const keyword of tags.keywords ?? []) add(keyword, "keyword");

  const merged: Intent = {
    ...intent,
    genres: unionTags(intent.genres, tags.genres ?? []),
    moods: unionTags(intent.moods, tags.moods ?? []),
    occasions: unionTags(intent.occasions, tags.occasions ?? []),
    keywords: unionTags(intent.keywords, tags.keywords ?? []),
    evidence: [...intent.evidence, ...additions],
  };
  merged.summary = summarizeIntent(merged);
  return merged;
}
