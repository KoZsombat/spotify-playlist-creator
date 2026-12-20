# Feature map

Flow → routes/files → tests → risk tier → proof. Risk tiers: **High** (auth, generation, Spotify
writes), **Medium** (library/import/edit), **Low** (landing/health/static). UI flows need
product-ui proof at 1440×900 and 390×844 per task; that proof is not in CI.

| Flow | Routes / files | Tests | Risk | Proof command / how verified |
|---|---|---|---|---|
| Landing / auth | `/`, `/api/auth/*`, `/api/sign-in/spotify`, `/api/spotify/status`, `app/page.tsx`, `components/sign-in-button.tsx`, `components/sign-out-button.tsx`, `lib/auth.ts`, `lib/session.ts`, `lib/oauth-debug.ts`, `app/(app)/layout.tsx` | No route test for sign-in/status yet; manual OAuth check; UI proof per task | High | `bun run typecheck`, `bun run build`, product-ui screenshots at 1440×900 + 390×844; `bun test` (no oracle covers auth); `gh pr` review for auth changes |
| Create / generate | `/create`, `components/create/create-wizard.tsx` (wizard + localStorage draft + up to 200 picks), `components/create/seed-picker.tsx`, `components/create/intent-chips.tsx`, `/api/generate`, `/api/interpret`, `/api/tracks/search`, `lib/music/{intent,interpret,llm,similar,planner,generate,generate-service}.ts`, `lib/spotify/*` | `lib/music/engine.test.ts`, `similar.test.ts`, `generate-service.test.ts`, `interpret.test.ts`, `lib/spotify/client.test.ts`, `lib/spotify/market.test.ts`, `lib/spotify/dto.test.ts`, `app/api/generate/route.test.ts`, `lib/http.test.ts` (145 tests across 12 files total) | High | `bun test`; product-ui proof of wizard steps (prompt, picks, Smart match source, warnings, draft restore) at both viewports |
| Publish playlist | `POST /api/playlists` (`app/api/playlists/route.ts`), `lib/spotify/client.ts` (`createPlaylist`, `addPlaylistItems`), `lib/creations.ts` | `app/api/playlists/route.test.ts` (auth/validation/upstream mapping; no network) | High | `bun test`; product-ui review of publish/created state and warnings at both viewports |
| Append / edit / remove tracks | `POST/DELETE /api/playlists/[id]/tracks`, `PATCH/DELETE /api/playlists/[id]`, `components/playlist-editor.tsx`, `/playlists/[playlistId]` | `app/api/playlists/route.test.ts` covers create/validation; editor behavior manual/UI proof | High | `bun test`; `bun run typecheck`; product-ui proof of edit/remove/confirm at 1440×900 + 390×844 |
| Library playlists / liked / tracks search | `GET /api/library/playlists`, `GET /api/library/playlists/[id]`, `GET /api/library/liked`, `GET /api/tracks/search`, `components/create/seed-picker.tsx` | `app/api/library/playlists/route.test.ts`; `lib/spotify/dto.test.ts`; `lib/http.test.ts` | Medium | `bun test`; product-ui proof of seed picker (search/liked/playlist, 200-pick cap) at both viewports |
| Local playlists / dashboard | `/dashboard`, `/playlists`, `GET /api/playlists`, `components/playlist-card.tsx`, `lib/creations.ts` | `app/api/playlists/route.test.ts` (GET auth/error path) | Medium | `bun run typecheck`; product-ui proof at 1440×900 + 390×844 |
| Player embed | `components/track-player.tsx`, `components/track-row.tsx` | No automated test (iframe embed) | Low | `bun run typecheck`; product-ui check of play/pause 30s preview at both viewports |
| Health / ops diagnostics | `GET /api/health`, `GET /api/spotify/status` (`lib/oauth-debug.ts`) | `app/api/health/route.test.ts` (shape/DB failure 503); status endpoint manual | Low | `bun test`; `curl -i http://127.0.0.1:3000/api/health` (DB up); `/api/spotify/status` checked on deploy |

## Current coverage (honest)

- 145 tests across 12 files (`bun test`): the 3 baseline music files (47 tests; remote main
  added additive engine tests), 8 hardening test files (95 tests) covering `lib/http`,
  `lib/spotify/market`, `lib/spotify/dto`, `lib/music/interpret`/`llm`, generate/health/library
  playlists/playlists routes, and `lib/spotify/client.test.ts` (remote search cache/retry).
- No UI browser suite in CI; UI proof stays per-task with product-ui checks at 1440×900 and
  390×844. No route test yet for `/api/sign-in/spotify` or `/api/spotify/status`.
- Route wrappers use Bun module mocks restored after each test; no test calls network or DB.
- `lib/music/engine.test.ts` gained additive remote tests during the origin/main sync; the
  hardening baseline hashes are recorded in `docs/specs/agent-workplace.log.md`.
