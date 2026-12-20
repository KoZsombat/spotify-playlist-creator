import { z } from "zod";
import { mapLimit } from "../async";
import type { SpotifyTrack } from "../spotify/types";
import type { Intent, MatchSource } from "../types";
import { extractJsonObject } from "./llm";

export type SimilarInput = {
  description: string;
  intent: Intent;
  seeds: readonly SpotifyTrack[];
};

export type SimilarDeps = {
  fetchImpl?: typeof fetch;
  llmKey?: string | null;
  llmBaseUrl?: string;
  llmModel?: string;
};

const DEEZER_BASE = "https://api.deezer.com";
const MAX_RELATED = 10;
const MAX_SEED_ARTISTS = 6;

const similarArtistsSchema = z.object({
  artists: z.array(z.string().max(60)).max(12),
});

const SYSTEM_PROMPT = `You expand a listener's brief and seed tracks into similar real recording artists for Spotify.
Reply with a single JSON object, no markdown, no commentary. Shape:
{
  "artists": string[]   // up to 10 real artist names similar to the description and seed tracks
}
Rules: return real, well-known recording artists (never invented names). Never invent track titles. Never include the seed artists themselves or any artist the listener excluded. Keep names plain (no songs or albums in the strings).`;

const normalizeName = (value: string) =>
  value.normalize("NFKD").toLowerCase().replace(/\s+/g, " ").trim();

function primaryArtistName(track: SpotifyTrack): string {
  return track.artists[0]?.name?.trim() ?? "";
}

function uniqueSeedArtists(seeds: readonly SpotifyTrack[], limit = Number.POSITIVE_INFINITY): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const seed of seeds) {
    const name = primaryArtistName(seed);
    const key = normalizeName(name);
    if (!key || seen.has(key) || names.length >= limit) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

function resolveLlmKey(deps: SimilarDeps): string | null {
  const raw = deps.llmKey !== undefined ? deps.llmKey : process.env.LLM_API_KEY;
  const key = raw?.trim();
  return key ? key : null;
}

/**
 * Trim, drop malformed names, excluded artists and seed artists, dedupe
 * case-insensitively and cap the list.
 */
function cleanArtists(raw: readonly string[], input: SimilarInput): string[] {
  const excluded = input.intent.excludeArtists
    .map((name) => normalizeName(name))
    .filter(Boolean);
  const seedKeys = new Set(uniqueSeedArtists(input.seeds).map((name) => normalizeName(name)));
  const seen = new Set<string>();
  const artists: string[] = [];

  for (const value of raw) {
    const name = value.trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 60) continue;
    const key = normalizeName(name);
    if (!key || seen.has(key) || seedKeys.has(key)) continue;
    if (excluded.some((artist) => key === artist || key.includes(artist))) continue;
    seen.add(key);
    artists.push(name);
    if (artists.length >= MAX_RELATED) break;
  }

  return artists;
}

function requestUserContent(input: SimilarInput): string {
  const { description, intent, seeds } = input;
  const seedLines =
    seeds.length > 0
      ? seeds
          .map((track) => {
            const artist = primaryArtistName(track) || "unknown artist";
            return `- "${track.name}" by ${artist}`;
          })
          .join("\n")
      : "- (none)";

  return [
    `Description: ${description}`,
    `Intent: ${JSON.stringify({
      genres: intent.genres,
      moods: intent.moods,
      occasions: intent.occasions,
      yearRange: intent.yearRange,
      energy: intent.energy,
      instrumental: intent.instrumental,
      excludeTags: intent.excludeTags,
      excludeArtists: intent.excludeArtists,
      includeArtists: intent.includeArtists,
    })}`,
    `Seed tracks (context only; never invent track titles):\n${seedLines}`,
    "Return up to 10 real artist names that fit the description and the seed tracks.",
  ].join("\n\n");
}

async function requestLlmArtists(
  input: SimilarInput,
  key: string,
  deps: SimilarDeps,
  fetchImpl: typeof fetch,
): Promise<string[]> {
  try {
    const baseUrl = (
      deps.llmBaseUrl ??
      process.env.LLM_BASE_URL ??
      "https://api.openai.com/v1"
    ).replace(/\/$/, "");
    const model = deps.llmModel ?? process.env.LLM_MODEL ?? "gpt-4o-mini";

    const response = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: requestUserContent(input) },
        ],
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!response.ok) return [];

    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content) return [];

    const parsed = similarArtistsSchema.safeParse(extractJsonObject(content));
    if (!parsed.success) return [];

    return cleanArtists(parsed.data.artists, input);
  } catch {
    return [];
  }
}

async function fetchDeezerRelatedForArtist(
  artist: string,
  fetchImpl: typeof fetch,
): Promise<string[]> {
  try {
    const searchResponse = await fetchImpl(
      `${DEEZER_BASE}/search/artist?q=${encodeURIComponent(artist)}&limit=1`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (!searchResponse.ok) return [];
    const searchPayload = (await searchResponse.json()) as {
      data?: { id?: unknown }[];
    };
    const id = searchPayload.data?.[0]?.id;
    if (id === undefined || id === null) return [];

    const relatedResponse = await fetchImpl(
      `${DEEZER_BASE}/artist/${encodeURIComponent(String(id))}/related?limit=5`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (!relatedResponse.ok) return [];
    const relatedPayload = (await relatedResponse.json()) as {
      data?: { name?: unknown }[];
    };
    const rows = Array.isArray(relatedPayload.data) ? relatedPayload.data : [];
    return rows
      .map((row) => (typeof row?.name === "string" ? row.name : ""))
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function requestDeezerArtists(input: SimilarInput, fetchImpl: typeof fetch): Promise<string[]> {
  const seedArtists = uniqueSeedArtists(input.seeds, MAX_SEED_ARTISTS);
  if (seedArtists.length === 0) return [];

  const batches = await mapLimit(seedArtists, 3, (artist) =>
    fetchDeezerRelatedForArtist(artist, fetchImpl),
  );
  return cleanArtists(batches.flat(), input);
}

/**
 * Expand the brief and seed artists into similar artists: LLM first when a key
 * is configured, keyless Deezer related-artists fallback otherwise (or when the
 * LLM path fails). Never throws; any failure degrades to `source: "none"`.
 */
export async function expandSimilarArtists(
  input: SimilarInput,
  deps: SimilarDeps = {},
): Promise<{ artists: string[]; source: MatchSource }> {
  try {
    const fetchImpl = deps.fetchImpl ?? fetch;
    const key = resolveLlmKey(deps);

    if (key) {
      const artists = await requestLlmArtists(input, key, deps, fetchImpl);
      if (artists.length > 0) return { artists, source: "llm" };
    }

    const artists = await requestDeezerArtists(input, fetchImpl);
    return artists.length > 0
      ? { artists, source: "deezer" }
      : { artists: [], source: "none" };
  } catch {
    return { artists: [], source: "none" };
  }
}

export async function resolveMatch(
  smart: boolean,
  input: SimilarInput,
  deps: SimilarDeps = {},
): Promise<{ artists: string[]; source: MatchSource }> {
  if (!smart) return { artists: [], source: "none" };
  return expandSimilarArtists(input, deps);
}
