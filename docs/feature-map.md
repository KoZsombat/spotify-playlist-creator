# Feature map

Flow → routes/files → tests → risk tier → proof. Risk tiers: **High** (auth, generation, Spotify
writes), **Medium** (library/import/edit), **Low** (landing/health/static). UI flows need
product-ui proof at 1440×900 and 390×844 per task; that proof is not in CI.

| Flow | Routes / files | Tests | Risk | Proof command / how verified |
|---|---|---|---|---|
| Landing / auth | `/`, `components/sign-in-button.tsx`, `components/sign-out-button.tsx`, `app/api/auth/[...all]/route.ts`, `lib/auth.ts`, `lib/session.ts`, `app/(app)/layout.tsx` | No route test yet; manual sign-in; UI proof per task | High | `bun run typecheck`, `bun run build`, product-ui screenshots at 1440×900 + 390×844; `bun test` (no oracle covers auth) |
| Create / generate | `/create`, `components/create/create-wizard.tsx`, `components/create/seed-picker.tsx`, `components/create/intent-chips.tsx`, `app/api/generate/route.ts`, `app/api/interpret/route.ts`, `app/api/tracks/search/route.ts`, `lib/music/{intent,interpret,llm,similar,planner,generate,generate-service}.ts`, `lib/spotify/*` | Oracle: `lib/music/engine.test.ts` (planner/generate/scoring), `similar.test.ts` (Smart match LLM/Deezer/degrade), `generate-service.test.ts` (request schema + orchestration). Task 4 adds `lib/music/interpret.test.ts`, `app/api/generate/route.test.ts`, `lib/spotify/market.test.ts`, `lib/spotify/dto.test.ts`, `lib/http.test.ts` | High | `bun test lib/music` now; product-ui proof of wizard steps (prompt, seeds, Smart match source, strict era, empty-pool warning) at 1440×900 + 390×844 |
| Publish playlist | `POST /api/playlists` in `app/api/playlists/route.ts`, `lib/spotify/client.ts` (`createPlaylist`, `addPlaylistItems`), `lib/creations.ts` | No route test yet; Task 4 adds `app/api/playlists/route.test.ts` (auth/validation/upstream mapping; no network) | High | `bun test` after Task 4; product-ui review of publish/created state and warnings at both viewports |
| Append / edit / remove tracks | `POST/DELETE /api/playlists/[id]/tracks`, `PATCH/DELETE /api/playlists/[id]`, `components/playlist-editor.tsx`, `/playlists/[playlistId]` | No route test yet; editor behavior only manual/UI proof | High | `bun test` (engine only today), `bun run typecheck`; product-ui proof of edit/remove/confirm at 1440×900 + 390×844 |
| Library playlists / liked / tracks search | `GET /api/library/playlists`, `GET /api/library/playlists/[id]`, `GET /api/library/liked`, `GET /api/tracks/search`, `components/create/seed-picker.tsx` | No route test yet; Task 4 adds `app/api/library/playlists/route.test.ts`; `dto.test.ts` covers mapping edge cases | Medium | `bun test` after Task 4; product-ui proof of seed picker at both viewports |
| Local playlists / dashboard | `/dashboard`, `/playlists`, `GET /api/playlists`, `components/playlist-card.tsx`, `lib/creations.ts` | No test yet; `app/api/playlists/route.test.ts` in Task 4 covers GET auth/error path | Medium | `bun run typecheck`; product-ui proof at 1440×900 + 390×844 |
| Player embed | `components/track-player.tsx`, `components/track-row.tsx` | No automated test (iframe embed) | Low | `bun run typecheck`; product-ui check of play/pause 30s preview at both viewports; runtime proof per task |
| Health | `GET /api/health` (`app/api/health/route.ts`) | Task 4 adds `app/api/health/route.test.ts` (response shape, DB failure 503) | Low | `bun test` after Task 4; `curl -i http://127.0.0.1:3000/api/health` when running locally (DB up) |

## Current coverage (honest)

- Today: 47 tests in 3 files — `lib/music/engine.test.ts`, `lib/music/similar.test.ts`,
  `lib/music/generate-service.test.ts` — all pure music engine/service seams.
- Gaps named for Task 4: `lib/http.ts`, `lib/spotify/market.ts`, `lib/spotify/dto.ts`,
  `lib/music/interpret.ts`/`llm.ts` extraction/fallback, and route wrappers for generate, health,
  library playlists, and playlists. No UI browser suite in CI; UI proof stays per-task.
- Oracle files stay byte-identical (`git hash-object` baseline recorded in the active spec log).
