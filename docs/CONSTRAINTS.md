# Constraints

Hard rules for this repository. A change that needs to break one is a spec decision, not a
drive-by edit.

## Stack and runtime

- Next.js 15 App Router, React 19, TypeScript strict, Tailwind v4, Bun 1.3+; Postgres via Docker
  locally (`bun run setup`), Better Auth for auth/sessions.
- Do not add runtime dependencies without explicit approval. No external assets or remote fonts.
- Tokens live only in `app/globals.css`; no raw hex in components.

## Spotify API surface (February 2026)

- Never call retired endpoints or fields: `/recommendations`, `/artists/{id}/related-artists`,
  audio features, batch track/artist fetches, track popularity, artist genres, or the old
  `/playlists/{id}/tracks` alias (use `/playlists/{id}/items`).
- Search pages cap at 10 results and 100 hits per query; playlist item pages cap at 50; publish
  adds at most 100 tracks per request. The client paginates with `offset`.
- Search uses a client-credentials app token with an explicit market (`SPOTIFY_MARKET`, default
  `US`, overridden by the requested language's home market) because a user token ignores
  `market`.

## Query and filtering rules

- Only field-filtered queries (`genre:`, `artist:`, `year:`) and explicit quoted phrases may be
  sent to search. Never send prompt keywords as unquoted search text.
- Decade/range briefs use strict `year:` filters (wide ranges sliced by decade); single years
  become `[year-1, year+1]`; open-ended years such as `2015+` become `[2015, 2026]`.
- Moods, occasions, languages and instrumental are never sent to search; they shape the brief
  and Smart match.
- `artist:` results must be re-checked for an exact normalized artist-name match before scoring
  (Spotify's artist filter is fuzzy).
- Clean requested → explicit tracks filtered; vetoes filter titles, albums and artist names;
  requested year range is strictly enforced in selection.
- Never add off-brief filler. If the matching pool is short, return fewer tracks with a visible
  warning in `stats.warnings`.
- A generic catalog fallback runs only when the brief has no structured intent at all.
- Up to 18 weighted queries; 8 seed-artist queries, 6 related-artist queries; default 2 tracks
  per artist, relaxed only when the pool is thin; max 100 hits per query and 10–200 tracks per
  playlist. Accept up to 200 picks/seedIds; only the first 8 seed artists become `artist:` queries.
- Wizard draft persistence uses browser `localStorage` for non-secret playlist content only; it
  is cleared on publish/reset and must never contain tokens or credentials.

## Smart match

- On by default; off returns `mode: "local"` and no related artists.
- LLM phase (only with `LLM_API_KEY`): 4s timeout. Keyless or on LLM failure, Deezer related
  artists for up to 8 seed artists: 4s timeout (at most 8s total). Caps: 10 related artists.
- Never throws; any failure degrades to `source: "none"`.

## UI system

- Main colour `#1ED760`; dark only (`color-scheme: dark`, no light theme).
- No borders, gradients, shadows, glows, blur or dot patterns; use surface lightness steps
  (`bg → surface → surface-2 → surface-3`) and spacing. See `STYLE.md`.
- Motion: 150ms ease-out colour/background transitions only; no transforms/loops;
  `prefers-reduced-motion` instant. System fonts only; touch targets ≥ 44px.
- UI changes need product-ui proof at 1440×900 and 390×844 per task.

## Secrets and tests

- Never read, print, log or commit `.env` values; API error messages and doctor output show env
  key names and remediation only. CI uses non-secret stub env.
- No test or CI step may call Spotify, Deezer or an LLM; use injected fetch, fakes and mocks.
- The 3 baseline oracle test files (`lib/music/engine.test.ts`, `lib/music/similar.test.ts`,
  `lib/music/generate-service.test.ts`, 47 tests) stayed byte-identical during hardening; any
  later change (e.g. remote main's additive tests) is recorded in the spec log.
- Zero ESLint warnings; formatting is Prettier 3 on code/config only (docs, README, STYLE,
  lockfile ignored).

## Documentation retention

- Keep durable facts in `docs/decisions.md`, `docs/CONTEXT.md` and the trust-doc set.
- Finished-loop evidence, session logs, done specs and the stray log are stripped from the tree
  once the loop finishes; git history keeps them. Active spec + log live in `docs/specs/`.
- `docs/program.md` lists active specs only and must pass `sh scripts/program-check.sh`.
