import type { Intent } from "../types";
import { LEXICON } from "./lexicon";

export type QueryPlan = {
  q: string;
  group: "seed" | "related" | "genre" | "keyword" | "era" | "fallback";
  weight: number;
};

const MAX_QUERIES = 18;

/**
 * Spotify's `genre:` field matches track metadata instead of names, so the
 * words in the brief never turn into titles or artists that merely spell them.
 */
const genreTag = (label: string) => {
  const target = label.toLowerCase();
  const entry = LEXICON.find((candidate) => candidate.label.toLowerCase() === target);
  return entry?.spotifyTag ?? label;
};

const genreQuery = (label: string) => `genre:"${genreTag(label)}"`;

function decadeSlices([start, end]: [number, number]): [number, number][] {
  const slices: [number, number][] = [];
  for (let decade = Math.floor(start / 10) * 10; decade <= end; decade += 10) {
    const sliceStart = Math.max(start, decade);
    const sliceEnd = Math.min(end, decade + 9);
    if (sliceStart <= sliceEnd) slices.push([sliceStart, sliceEnd]);
  }
  return slices;
}

/**
 * Spotify-search-shaped queries. Weights feed the scorer: a track found by a
 * seed-artist query is a stronger signal than one found by a loose keyword.
 *
 * Moods, occasions, languages and instrumental are deliberately not sent to
 * search: Spotify has no metadata for them, so they only match track titles
 * that happen to contain the word. Only field-filtered queries and explicit
 * quoted phrases are issued.
 */
export function planQueries(
  intent: Intent,
  seedArtists: readonly string[] = [],
  _targetTracks = 50,
  relatedArtists: readonly string[] = [],
): QueryPlan[] {
  const plans: QueryPlan[] = [];
  const seen = new Set<string>();
  const genres = intent.genres.slice(0, 3);
  const primary = genres[0];
  const range = intent.yearRange;
  const shortRange = range !== null && range[1] - range[0] <= 24;
  const yearFilter = shortRange && range ? `year:${range[0]}-${range[1]}` : null;

  const add = (q: string, group: QueryPlan["group"], weight: number): boolean => {
    const cleaned = q.replace(/\s+/g, " ").trim();
    if (!cleaned || plans.length >= MAX_QUERIES) return false;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    plans.push({ q: cleaned, group, weight });
    return true;
  };

  const seenArtists = new Set<string>();
  const seedKeys = new Set<string>();
  for (const rawArtist of seedArtists) {
    const artist = rawArtist.trim();
    const key = artist.toLowerCase();
    if (!key) continue;
    seedKeys.add(key);
    if (seenArtists.has(key) || seenArtists.size >= 6) continue;
    seenArtists.add(key);
    add(
      yearFilter ? `artist:"${artist}" ${yearFilter}` : `artist:"${artist}"`,
      "seed",
      1.3,
    );
  }

  let relatedCount = 0;
  for (const rawArtist of relatedArtists) {
    const artist = rawArtist.trim();
    const key = artist.toLowerCase();
    if (!artist || seedKeys.has(key) || seenArtists.has(key) || relatedCount >= 6) {
      continue;
    }
    const added = add(
      yearFilter ? `artist:"${artist}" ${yearFilter}` : `artist:"${artist}"`,
      "related",
      1.2,
    );
    if (!added) continue;
    seenArtists.add(key);
    relatedCount++;
  }

  if (!intent.yearRange) {
    for (const genre of genres) add(genreQuery(genre), "genre", 1);
  } else if (shortRange) {
    for (const genre of genres) {
      add(`${genreQuery(genre)} ${yearFilter}`, "genre", 1.05);
    }
  } else {
    // Wide ranges are sliced into `year:` queries Spotify can actually use.
    const reservedKeywords = Math.min(intent.keywords.length, 3);
    let sliceBudget = Math.max(0, MAX_QUERIES - plans.length - reservedKeywords);
    const slices = decadeSlices(intent.yearRange);
    outer: for (const genre of genres) {
      for (const [start, end] of slices) {
        if (sliceBudget <= 0) break outer;
        const added = add(
          `${genreQuery(genre)} year:${start}-${end}`,
          "era",
          0.9,
        );
        if (added) sliceBudget--;
      }
    }
  }

  for (const rawKeyword of intent.keywords.slice(0, 3)) {
    const keyword = rawKeyword.replace(/"/g, "").replace(/\s+/g, " ").trim();
    if (!keyword) continue;
    add(
      primary ? `"${keyword}" ${genreQuery(primary)}` : `"${keyword}"`,
      "keyword",
      0.7,
    );
  }

  if (plans.length === 0) {
    add("popular hits", "fallback", 0.6);
    add("indie mix", "fallback", 0.55);
  }

  return plans;
}
