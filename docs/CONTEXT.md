# Context

Crate turns a free-text vibe and a few anchor tracks into a Spotify playlist. A signed-in user
describes the music, optionally picks seed tracks and leaves Smart match on, reviews the
search-driven tracklist (10–200 tracks), and publishes it to their Spotify account. Nothing is
written to Spotify until the user presses create.

## Vocabulary

| Term | Meaning |
|---|---|
| Seed / pick | A track the user already chose (step 3, "Your picks", up to 200) used as context and an anchor for artist queries and affinity scoring; only the first 8 seed artists become `artist:` queries. Picks are also analyzed into pick tags. |
| Pick tag | A tag derived from selected picks (picked artist, or genre/mood/occasion/keyword inferred from pick metadata), shown under "From your picks" in Review; pick-derived genres and quoted keywords also enter planner criteria. |
| Anchor | A seed track or named artist whose vibe the brief is expected to match. |
| Smart match | On by default; expands the brief and seed artists into related artists (LLM first, keyless Deezer fallback), then plans `artist:` queries for them. Toggleable off (`smart: false` = local matching only). |
| Related artist | An artist returned by Smart match (`MatchSource` `llm` or `deezer`), capped at 10 and never a seed or vetoed artist. |
| Off-brief filler | Tracks added only to reach the requested count. Never added: a short playlist is returned with a visible warning. |
| Field-filtered query | Spotify search using `genre:`, `artist:` or `year:` fields, plus explicitly quoted phrases; free-text prompt words are never sent unquoted. |
| Intent | Structured parse of the brief and picks: genres, moods, occasions, languages, keywords, exclude keywords/tags/artists, include artists, energy, popularity target, year range, instrumental, explicit allowed, `maxPerArtist` (default 2), evidence (brief items plus `source: "picks"`), summary. |
| Match source | `GenerateResult.match.source`: `llm`, `deezer` or `none`, plus `mode` `smart`/`local` and `relatedArtists` count. |
| Oracle tests | The 3 existing `lib/music/*.test.ts` files (47 tests), frozen byte-for-byte while hardening. |
| Verify gate | `bash verify.sh` (or `bun run verify`): format check, lint, typecheck, test, build, program check, trust-doc presence and stale-link checks. |
| Trust docs | `AGENTS.md` plus the `docs/` set listed in `docs/specs/README.md`; living references agents read before working. |

## Architecture and route map

Next.js 15 App Router + React 19 + Tailwind v4 on Bun, Better Auth (Spotify OAuth) with Postgres
(`pg`). Parsing/planning/scoring are pure modules in `lib/music/`; Spotify I/O lives in
`lib/spotify/`; route handlers are thin wrappers over services and `lib/http.ts`.

| Route | Method | Purpose / files |
|---|---|---|
| `/` | page | Landing + Spotify sign-in (`app/page.tsx`, `components/sign-in-button.tsx`) |
| `/api/auth/*` | GET/POST | Better Auth handler (`app/api/auth/[...all]/route.ts`, `lib/auth.ts`, `lib/oauth-debug.ts`) |
| `/api/sign-in/spotify` | GET | Starts Spotify OAuth via server redirect; a plain link works without client JS (`app/api/sign-in/spotify/route.ts`) |
| `/api/spotify/status` | GET | Public diagnostic: deployed Client ID/redirect URI, credential validity, last OAuth callback outcome, caller session state; never returns secrets (`app/api/spotify/status/route.ts`) |
| `/dashboard`, `/playlists` | page | Creations reconciled against the live accessible Spotify library (`app/(app)/dashboard/page.tsx`, `app/(app)/playlists/page.tsx`) |
| `/create` | page | 4-step wizard (`app/(app)/create/page.tsx`, `components/create/create-wizard.tsx`) |
| `/playlists`, `/playlists/[playlistId]` | page | Local library and editor (`components/playlist-editor.tsx`) |
| `/api/generate` | POST | `app/api/generate/route.ts` → `lib/music/generate-service.ts` → `interpret.ts`, `similar.ts`, `generate.ts` |
| `/api/interpret` | POST | Parsed intent with optional `seedIds` pick tags (`app/api/interpret/route.ts`) |
| `/api/tracks/search` | GET | Seed track search (`app/api/tracks/search/route.ts`) |
| `/api/library/playlists`, `/api/library/playlists/[id]`, `/api/library/liked` | GET | Spotify library as seed sources (`app/api/library/**`) |
| `/api/playlists`, `/api/playlists/[id]`, `/api/playlists/[id]/tracks` | GET/POST/PATCH/DELETE | Local creations + Spotify publish/edit/append/remove (`app/api/playlists/**`, `lib/creations.ts`) |
| `/api/health` | GET | DB-aware health probe (`app/api/health/route.ts`) |

## Reading order

`AGENTS.md` → `README.md` → `docs/CONTEXT.md` → `docs/decisions.md` → `docs/EXEMPLARS.md`.
Then `docs/CONSTRAINTS.md`, `docs/security.md`, `docs/feature-map.md`, `docs/mistakes.md` and
`docs/specs/README.md` as needed.

## Known limits

- Spotify dev mode: up to 5 allowlisted authenticated accounts and an owner with Premium, small daily API quota (`QUOTA_EXCEEDED`), retired
  endpoints (no recommendations, related-artists, audio features, batch fetches, track popularity
  or artist genres); search caps 10 results per page and 100 per query, playlist item pages cap
  50, publish adds at most 100 tracks per request.
- Search results are cached in memory for 5 minutes per process (cache and app token reset on
  restart/cold start).
- Moods and occasions have no Spotify metadata, so they shape the brief, pick-tag display and Smart
  match only;
  popularity and genre vetoes work from text (titles, albums, artist names).
- LLM is optional: without `LLM_API_KEY`, interpretation uses the deterministic parser and local
  pick-tag analysis, and Smart match falls back to Deezer for seed artists (or stays local with
  no seeds). With a key, pick analysis sends at most the first 40 picked tracks' name, artists and
  album to the same OpenAI-compatible model.
- Playlists request 10–200 tracks and accept up to 200 picks/seed tracks; narrow briefs can yield fewer with a warning. Followed
  playlists appear as metadata but cannot be used as a track source. Single-tenant per signed-in
  user; no admin surface.
- "Created with Crate" and dashboard creations are reconciled against the live accessible Spotify
  library: deleted or inaccessible playlists are hidden, duplicate local rows collapse by Spotify
  id, and live name/description/visibility/track count/cover replace stale local copies.
- The wizard draft (basics, brief, picks, generated result/tracks) persists in browser
  `localStorage` and restores on reload; publishing or resetting clears it. No tokens or secrets
  are stored there.
