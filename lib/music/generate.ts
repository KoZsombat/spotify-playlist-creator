import { mapLimit } from "../async";
import type { SpotifyTrack } from "../spotify/types";
import type { Intent } from "../types";
import { containsPhrase } from "./intent";
import { planQueries, type QueryPlan } from "./planner";
import { normalizeName, uniquePrimaryArtistNames } from "./text";

export type TrackSource = {
  search(query: string, limit: number): Promise<SpotifyTrack[]>;
};

export type GenerateOptions = {
  intent: Intent;
  source: TrackSource;
  seeds?: readonly SpotifyTrack[];
  relatedArtists?: readonly string[];
  limit?: number;
  includeSeeds?: boolean;
  concurrency?: number;
};

export type GeneratedPlaylist = {
  tracks: SpotifyTrack[];
  stats: {
    queries: number;
    candidates: number;
    sourceTracks: number;
    artistCap: number;
    warnings: string[];
  };
};

type Candidate = {
  track: SpotifyTrack;
  /** Highest weight per query group that surfaced this track. */
  groups: Map<QueryPlan["group"], number>;
  bestRank: number;
};

type Scored = { track: SpotifyTrack; score: number; groups: Candidate["groups"] };

const GROUP_ORDER: QueryPlan["group"][] = [
  "seed",
  "related",
  "genre",
  "keyword",
  "era",
  "fallback",
];

const trackKey = (track: SpotifyTrack) =>
  `${track.name.toLowerCase()}|${track.artists[0]?.id ?? ""}`;

function primaryArtist(track: SpotifyTrack) {
  return track.artists[0];
}

function isAllowed(track: SpotifyTrack, intent: Intent): boolean {
  if (track.is_local || !track.id) return false;
  if (!intent.explicitAllowed && track.explicit) return false;

  if (intent.yearRange) {
    const rawYear = (track.album.release_date ?? "").slice(0, 4);
    const year = rawYear.length === 4 ? Number(rawYear) : Number.NaN;
    const [start, end] = intent.yearRange;
    if (!Number.isFinite(year) || year < start || year > end) return false;
  }

  const artists = track.artists.map((artist) => normalizeName(artist.name));
  if (
    intent.excludeArtists.some((name) => {
      const target = normalizeName(name);
      return artists.some((artist) => artist.includes(target));
    })
  ) {
    return false;
  }

  if (intent.excludeKeywords.length > 0 || intent.excludeTags.length > 0) {
    const haystack = normalizeName(
      `${track.name} ${track.album.name} ${track.artists.map((artist) => artist.name).join(" ")}`,
    );
    if (intent.excludeKeywords.some((keyword) => containsPhrase(haystack, keyword))) {
      return false;
    }
    if (intent.excludeTags.some((tag) => containsPhrase(haystack, tag))) {
      return false;
    }
  }

  return true;
}

type ScoreContext = {
  seedArtists: Set<string>;
  relatedArtists: Set<string>;
  seedAlbums: Set<string>;
  intent: Intent;
};

function scoreCandidate(candidate: Candidate, context: ScoreContext): number {
  const { track, groups } = candidate;
  const { intent } = context;

  let score = 0;
  let groupTotal = 0;
  for (const weight of groups.values()) groupTotal += weight;
  score += Math.min(groupTotal, 1.9);

  // Track popularity was removed from the Web API in February 2026.
  if (typeof track.popularity === "number") {
    score += (1 - Math.abs(track.popularity - intent.popularityTarget) / 100) * 0.6;
  }

  const artistName = normalizeName(primaryArtist(track)?.name ?? "");
  if (context.seedArtists.has(artistName)) score += 0.85;
  else if (context.relatedArtists.has(artistName)) score += 0.6;
  if (context.seedAlbums.has(normalizeName(track.album.name))) score += 0.3;

  if (intent.includeArtists.some((name) => containsPhrase(artistName, normalizeName(name)))) {
    score += 1.4;
  }

  score += 0.3 * (1 - Math.min(candidate.bestRank, 50) / 50);

  return score;
}

function observedArtistCap(tracks: readonly SpotifyTrack[]): number {
  const perArtist = new Map<string, number>();
  for (const track of tracks) {
    const artistId = primaryArtist(track)?.id;
    if (!artistId) continue;
    perArtist.set(artistId, (perArtist.get(artistId) ?? 0) + 1);
  }
  return Math.max(0, ...perArtist.values());
}

function interleave(chosen: Scored[]): Scored[] {
  const buckets = new Map<QueryPlan["group"], Scored[]>();
  for (const item of chosen) {
    let best: QueryPlan["group"] = "fallback";
    let bestWeight = -1;
    for (const [group, weight] of item.groups) {
      if (weight > bestWeight) {
        best = group;
        bestWeight = weight;
      }
    }
    const bucket = buckets.get(best) ?? [];
    bucket.push(item);
    buckets.set(best, bucket);
  }

  const ordered: Scored[] = [];
  const active = GROUP_ORDER.filter((group) => buckets.has(group));
  let remaining = chosen.length;
  while (remaining > 0) {
    for (const group of active) {
      const bucket = buckets.get(group);
      const next = bucket?.shift();
      if (!next) continue;
      ordered.push(next);
      remaining--;
    }
  }
  return ordered;
}

/**
 * Search-driven generator. Spotify removed /recommendations, /related-artists
 * and audio features for new apps, so this builds a candidate pool from
 * description-derived searches, scores it, and enforces artist diversity.
 */
export async function generateTracks({
  intent,
  source,
  seeds = [],
  relatedArtists = [],
  limit = 50,
  includeSeeds = true,
  concurrency = 4,
}: GenerateOptions): Promise<GeneratedPlaylist> {
  const seedTracks = includeSeeds ? seeds.slice(0, limit) : [];
  if (seedTracks.length >= limit) {
    // The user's own picks already fill the playlist; searching would only
    // waste quota and could fail on a vague brief.
    return {
      tracks: seedTracks,
      stats: {
        queries: 0,
        candidates: 0,
        sourceTracks: seedTracks.length,
        artistCap: observedArtistCap(seedTracks),
        warnings: [],
      },
    };
  }
  const seedArtistNames = uniquePrimaryArtistNames(seeds);
  const seedArtists = new Set(seedArtistNames.map(normalizeName));
  const seedAlbums = new Set(seeds.map((track) => normalizeName(track.album.name)));
  const relatedArtistSet = new Set(
    relatedArtists
      .map((name) => normalizeName(name))
      .filter((name) => name.length > 0 && !seedArtists.has(name)),
  );

  const plans = planQueries(intent, seedArtistNames, relatedArtists);
  const responses = await mapLimit(plans, concurrency, async (plan) => {
    try {
      // Era slices only widen the pool; 50 hits each halves the request count.
      return { plan, tracks: await source.search(plan.q, plan.group === "era" ? 50 : 100) };
    } catch (error) {
      // A single failed query should not sink the whole generation.
      if (plan === plans[0]) throw error;
      return { plan, tracks: [] as SpotifyTrack[] };
    }
  });

  const candidates = new Map<string, Candidate>();
  for (const { plan, tracks } of responses) {
    // Spotify's `artist:` filter is fuzzy ("Lush" returns "Lush Lotus").
    const expectedArtist = plan.artist ? normalizeName(plan.artist) : null;
    const matchedTracks = expectedArtist
      ? tracks.filter((track) =>
          track.artists.some((artist) => normalizeName(artist.name) === expectedArtist),
        )
      : tracks;
    matchedTracks.forEach((track, index) => {
      if (!track?.id) return;
      const existing = candidates.get(track.id);
      if (existing) {
        const previous = existing.groups.get(plan.group) ?? 0;
        existing.groups.set(plan.group, Math.max(previous, plan.weight));
        existing.bestRank = Math.min(existing.bestRank, index + 1);
        return;
      }
      candidates.set(track.id, {
        track,
        groups: new Map([[plan.group, plan.weight]]),
        bestRank: index + 1,
      });
    });
  }

  const allowed = [...candidates.values()].filter((candidate) =>
    isAllowed(candidate.track, intent),
  );

  const context: ScoreContext = {
    seedArtists,
    relatedArtists: relatedArtistSet,
    seedAlbums,
    intent,
  };

  const scored: Scored[] = allowed
    .map((candidate) => ({
      track: candidate.track,
      groups: candidate.groups,
      score: scoreCandidate(candidate, context),
    }))
    .sort((a, b) => b.score - a.score || a.track.id.localeCompare(b.track.id));

  const chosen: Scored[] = [];
  const chosenIds = new Set<string>();
  const nameKeys = new Set<string>();
  const artistCounts = new Map<string, number>();

  const addTrack = (item: Scored, artistCap: number): boolean => {
    if (chosen.length >= limit) return false;
    if (chosenIds.has(item.track.id)) return false;
    const key = trackKey(item.track);
    if (nameKeys.has(key)) return false;

    const artist = primaryArtist(item.track);
    if (artist) {
      const count = artistCounts.get(artist.id) ?? 0;
      if (count >= artistCap) return false;
      artistCounts.set(artist.id, count + 1);
    }
    chosenIds.add(item.track.id);
    nameKeys.add(key);
    chosen.push(item);
    return true;
  };

  for (const track of seedTracks) {
    const existing = candidates.get(track.id);
    const item: Scored = {
      track,
      score: Number.POSITIVE_INFINITY,
      groups: existing?.groups ?? new Map([["seed", 1.3]]),
    };
    if (chosenIds.has(track.id)) continue;
    addTrack(item, Number.POSITIVE_INFINITY);
  }

  const caps = [intent.maxPerArtist, intent.maxPerArtist + 1, 6, Number.POSITIVE_INFINITY];
  for (const cap of caps) {
    for (const item of scored) {
      if (chosen.length >= limit) break;
      addTrack(item, cap);
    }
    if (chosen.length >= limit) break;
  }

  const tracks = interleave(chosen)
    .map((item) => item.track)
    .slice(0, limit);
  const warnings: string[] = [];
  if (chosen.length < limit) {
    warnings.push(
      `Only ${chosen.length} of ${limit} matching tracks were found; off-brief filler was not added.`,
    );
  }

  // Report the real observed maximum instead of the cap that happened to fill the list.
  const artistCap = observedArtistCap(tracks);

  return {
    tracks,
    stats: {
      queries: plans.length,
      candidates: candidates.size,
      sourceTracks: seedTracks.length,
      artistCap,
      warnings,
    },
  };
}
