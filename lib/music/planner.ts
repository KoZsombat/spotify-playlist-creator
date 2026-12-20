import type { Intent } from "../types";
import { LEXICON } from "./lexicon";

export type QueryPlan = {
  q: string;
  group: "seed" | "related" | "genre" | "keyword" | "era" | "fallback";
  weight: number;
  /** Exact artist expected from an `artist:` field query; results are validated against it. */
  artist?: string;
};

const MAX_QUERIES = 18;
const MAX_SEED_ARTIST_QUERIES = 8;
const MAX_RELATED_ARTIST_QUERIES = 6;

/** Spotify quoted fields cannot carry quotes or line breaks safely. */
const cleanQueryText = (value: string) =>
  value.replace(/["\\\r\n\t]/g, " ").replace(/\s+/g, " ").trim();

/**
 * Spotify's `genre:` field matches track metadata instead of names, so the
 * words in the brief never turn into titles or artists that merely spell them.
 */
const genreTag = (label: string) => {
  const target = label.toLowerCase();
  const entry = LEXICON.find((candidate) => candidate.label.toLowerCase() === target);
  return entry?.spotifyTag ?? label;
};

const genreQuery = (label: string) => {
  const tag = cleanQueryText(genreTag(label));
  return tag ? `genre:"${tag}"` : "";
};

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
 * quoted phrases are issued; the generic catalog fallback runs only when the
 * brief has no structured intent at all.
 */
export function planQueries(
  intent: Intent,
  seedArtists: readonly string[] = [],
  relatedArtists: readonly string[] = [],
): QueryPlan[] {
  const plans: QueryPlan[] = [];
  const seen = new Set<string>();
  const genres = intent.genres
    .map((genre) => genre.trim())
    .filter(Boolean)
    .slice(0, 3);
  const primary = genres[0];
  const primaryQuery = primary ? genreQuery(primary) : "";
  const range = intent.yearRange;
  const shortRange = range !== null && range[1] - range[0] <= 24;
  const yearFilter = shortRange && range ? `year:${range[0]}-${range[1]}` : null;

  const add = (
    q: string,
    group: QueryPlan["group"],
    weight: number,
    artist?: string,
  ): boolean => {
    const cleaned = q.replace(/\s+/g, " ").trim();
    if (!cleaned || plans.length >= MAX_QUERIES) return false;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    plans.push({ q: cleaned, group, weight, ...(artist ? { artist } : {}) });
    return true;
  };

  const artistQuery = (artist: string) => {
    const safe = cleanQueryText(artist);
    if (!safe) return "";
    return yearFilter ? `artist:"${safe}" ${yearFilter}` : `artist:"${safe}"`;
  };

  const seedKeys = new Set<string>();
  for (const rawArtist of seedArtists) {
    const artist = cleanQueryText(rawArtist);
    const key = artist.toLowerCase();
    if (!key) continue;
    seedKeys.add(key);
    if (seedKeys.size > MAX_SEED_ARTIST_QUERIES) continue;
    add(artistQuery(artist), "seed", 1.3, artist);
  }

  let relatedCount = 0;
  for (const rawArtist of relatedArtists) {
    const artist = cleanQueryText(rawArtist);
    const key = artist.toLowerCase();
    if (!artist || seedKeys.has(key) || relatedCount >= MAX_RELATED_ARTIST_QUERIES) {
      continue;
    }
    if (!add(artistQuery(artist), "related", 1.2, artist)) continue;
    seedKeys.add(key);
    relatedCount++;
  }

  const slices = range && !shortRange ? decadeSlices(range) : [];
  const reservedKeywords = Math.min(intent.keywords.length, 3);
  let sliceBudget = Math.max(0, MAX_QUERIES - plans.length - reservedKeywords);

  if (genres.length > 0) {
    if (!range) {
      for (const genre of genres) {
        const query = genreQuery(genre);
        if (query) add(query, "genre", 1);
      }
    } else if (shortRange) {
      for (const genre of genres) {
        const query = genreQuery(genre);
        if (query) add(`${query} ${yearFilter}`, "genre", 1.05);
      }
    } else {
      // Wide ranges are sliced into `year:` queries Spotify can actually use.
      outer: for (const genre of genres) {
        const query = genreQuery(genre);
        if (!query) continue;
        for (const [start, end] of slices) {
          if (sliceBudget <= 0) break outer;
          const added = add(`${query} year:${start}-${end}`, "era", 0.9);
          if (added) sliceBudget--;
        }
      }
    }
  } else if (range) {
    // Era-only briefs still use field filters instead of the generic catalog fallback.
    if (shortRange) {
      add(`year:${range[0]}-${range[1]}`, "era", 0.9);
    } else {
      for (const [start, end] of slices) {
        if (sliceBudget <= 0) break;
        if (add(`year:${start}-${end}`, "era", 0.9)) sliceBudget--;
      }
    }
  }

  for (const rawKeyword of intent.keywords.slice(0, 3)) {
    const keyword = cleanQueryText(rawKeyword.replace(/"/g, ""));
    if (!keyword) continue;
    add(
      primaryQuery ? `"${keyword}" ${primaryQuery}` : `"${keyword}"`,
      "keyword",
      0.7,
    );
  }

  const hasStructuredIntent =
    genres.length > 0 ||
    intent.keywords.length > 0 ||
    range !== null ||
    seedKeys.size > 0 ||
    relatedCount > 0;
  if (plans.length === 0 && !hasStructuredIntent) {
    add("popular hits", "fallback", 0.6);
    add("indie mix", "fallback", 0.55);
  }

  return plans;
}
