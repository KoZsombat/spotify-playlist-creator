# Exemplars

Patterns to copy when adding or changing code. Paths are real files in this repo.

| Pattern | Paths | What to copy |
|---|---|---|
| Route → service → test seam | `app/api/generate/route.ts` → `lib/music/generate-service.ts` → `lib/music/generate-service.test.ts` | Thin route: parse JSON with zod, require auth, inject I/O deps into a pure-ish service (`runGenerate`), map errors with `jsonError`/`toHttpError`; test the service with fake deps, no network/DB. |
| Engine pipeline | `lib/music/planner.ts`, `lib/music/generate.ts`, `lib/music/engine.test.ts` | Keep planning, scoring, filtering and interleaving pure over a `TrackSource` interface; enforce strict year/clean/veto/artist cap and no-filler warnings; cover with table-driven pure tests. |
| Smart match | `lib/music/similar.ts`, `lib/music/similar.test.ts` | LLM-first with key, Deezer related-artist fallback, 4s per-phase `AbortSignal.timeout`, `deps.fetchImpl ?? fetch` injection, dedupe/clean/caps, never throws, returns `{ artists, source }`. |
| Memory / heuristic + LLM split | `lib/music/intent.ts`, `lib/music/llm.ts`, `lib/music/interpret.ts` | Deterministic parser always runs; optional LLM refines and silently falls back; schema-validate model JSON with zod-safe fallback. |
| Create wizard | `components/create/create-wizard.tsx` | 4 steps (Basics, Describe, Your picks, Review), live local intent chips, Smart match toggle, explicit warnings and match source, errors scoped to generate/publish; localStorage draft (restored on reload, cleared on publish/reset, no secrets) and up to 200 picks. |
| Server sign-in / OAuth diagnostics | `app/api/sign-in/spotify/route.ts`, `app/api/spotify/status/route.ts`, `lib/oauth-debug.ts`, `components/sign-in-button.tsx` | Plain-link server OAuth start forwarding Better Auth cookies; public status returns non-secret config + last callback outcome and only the caller's own session; link-based sign-in works without client JS. |
| Playlist editor | `components/playlist-editor.tsx` | Editable metadata with dirty tracking, optimistic track removal, confirm dialog for destructive remove, notices and errors, `router.refresh()`. |
| Design tokens / UI | `app/globals.css`, `STYLE.md`, `components/top-nav.tsx` | Tokens in `@theme inline`, utility classes (`card`, `btn*`, `input`, `chip`, `tab-bar`), dark-only borderless surfaces, sticky header + fixed mobile bottom tab bar with 44px targets, `aria-current`, reduced-motion transitions. |
| Migrations | `scripts/migrate.ts`, `lib/db.ts` | Idempotent Better Auth programmatic migration plus `initAppSchema()` for app-owned tables (`app_playlist`); run via `bun run db:migrate` and container entrypoint. |
| Spotify I/O | `lib/spotify/client.ts`, `lib/spotify/provider.ts`, `lib/spotify/dto.ts`, `lib/spotify/market.ts`, `lib/spotify/client.test.ts` | Paginate search at 10/page (100 cap) and playlist items at 50/page using `/playlists/{id}/items`; map DTOs; explicit market; 5-min in-memory search cache and retry of dropped requests; map `SpotifyError` to HTTP. |
| Input validation / errors | `lib/http.ts` | `parseJson(request, schema)` → `HttpError(400)`, `jsonError` for `HttpError`/`ZodError`/500, consistent `{ error }` bodies. |
