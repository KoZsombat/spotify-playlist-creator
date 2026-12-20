# Playlist matching and product-ui redesign
Status: done
Tracker: none

## Change brief
- Problem: generated playlists drift from the brief and seed songs, and the app's UI reads like a generic dark card template.
- Current behavior: unquoted prompt words, plain text genre fallbacks, invalid `tag:hipster` track queries and an unfiltered "popular hits" fallback inject off-brief tracks; mood/energy/seed similarity barely steer selection; the UI uses bordered cards, gradients and glows everywhere.
- Proposed approach: make deterministic generation strict and honest (field-filtered queries only, hard era/clean/veto filters, no unrelated filler, short-list warnings), add a Smart match option that expands prompt + seed artists into similar-artist searches via the existing LLM config with a keyless Deezer related-artists fallback, and rebuild every screen in a dark, comfortable, borderless #1ED760 system.
- What could break: stricter filters return shorter playlists when the catalog is thin; LLM/Deezer calls add latency and can fail (must degrade silently to local matching); a wholesale UI rebuild touches every screen and must keep routes, accessible names, publish/edit flows and mobile usability.

## Problem
Crate is for someone who already has a few songs and a sentence describing the vibe. Today the generated playlist drifts off-brief: mood/energy and seed songs barely steer it, search queries built from leftover words and fallback results inject unrelated tracks, and era/clean/veto filters are soft. The user wants a real functional fix plus one extra option that helps steer matching, and a visual redesign of the app while keeping the same routes and Spotify publish/editor flow.

## Outcome
- Generated playlists only contain tracks from field-filtered queries (`genre:`, `artist:`, `year:`, explicit quoted phrases) or verified seed/similar artists; era, clean and veto rules are enforced; when the matching pool is too small the app returns fewer tracks with a visible warning instead of off-brief filler.
- Seed songs actually anchor results: seed artists are queried, and with Smart match on (default), the prompt + seed artists expand into similar artists via the existing `LLM_API_KEY` integration, or via the keyless Deezer related-artists API when no LLM is configured or the LLM call fails. The create flow shows a Smart match control, the match source (LLM / related artists / local), and any warnings.
- Every app surface (landing, shell/nav, dashboard, playlists, playlist detail/editor, create wizard, player) is rebuilt in one dark, comfortable, borderless system with `#1ED760` as the main colour, no gradients/glows/shadows/dot patterns, and Linear/Vercel/Spotify-desktop restraint; it works at 1440px and 390px and keeps existing routes, DTOs and Spotify write behaviour.
- `ACCEPT` exits 0 and the project build passes; STYLE.md passes `plan_check.py --new`; browser verification captures 1440×900 and 390×844 screenshots of the real app.

## Decided
- Matching approach: deterministic engine fixes + Smart match (LLM expansion when `LLM_API_KEY` is set, Deezer public related-artists fallback when it is absent or fails; no new API keys or npm dependencies).
- Hard constraints: era range strictly filters tracks by release year; clean and explicit rules enforced; a requested year range span > 24 years is sliced into `year:` queries; when the pool cannot fill the requested size, return fewer tracks with a warning instead of broad fillers.
- Query hygiene: prompt keywords are never sent as unquoted search text; structured queries use `genre:`, `artist:` and `year:` field filters, user-quoted phrases are sent quoted, and a generic catalog fallback is used only when no structured intent exists (never to fill a short list). Plain-language genre fallbacks, instrumental text suffixes and `tag:hipster` track queries are removed.
- Redesign: whole-app rebuild-from-facts, keeping routes, accessible names and data contracts; main colour `#1ED760`; dark-only, comfortable density; no borders, gradients, shadows, glows, glass blur or dot patterns; references Linear, Vercel, Spotify desktop. Retention stance: `none`.
- Exemplar: existing create flow -> `components/create/create-wizard.tsx`; existing generator -> `lib/music/generate.ts`; existing playlist editor -> `components/playlist-editor.tsx`.

## Non-goals
- No audio-feature or mood-metadata detection (Spotify removed audio features); moods/energy affect matching only through Smart match artist/query expansion and honest UI copy.
- No auth/scope changes, no database schema changes, no new npm packages, no external API keys, no collaborative/player feature additions.
- No landing-page fake stats, testimonials, or new routes; no changing the Spotify publish/edit API contract.

## Constraints
- Next.js 15, React 19, Bun, Tailwind v4, TypeScript strict; keep DTO shapes backwards-compatible and additive only.
- Spotify endpoints that remain after the Feb 2026 dev-mode migration only: search (10 per page, offset pagination), single track/artist/album, artist albums, user library/playlists, playlists/items.
- Smart match must be injectable and unit-testable with fake LLM/fetch; LLM and Deezer calls use short timeouts (≤6s), cap related artists (≤10), dedupe, and never throw out of generation.
- UI tokens live only in `app/globals.css` / `STYLE.md`; no raw hex values in components; contrast AA (4.5:1 body), keyboard operable, focus-visible, 44px touch targets on mobile, `prefers-reduced-motion` respected.
- Every new behavior gets deterministic Bun tests in `lib/music/*.test.ts` written before implementation; no test is weakened to pass.

## Vocabulary
- Seed / anchor - a track the user adds in step 3; its artist steers searches and, if `includeSeeds`, the track is kept in the result.
- Smart match - optional generation pass that expands the brief and seed artists into similar artists, then queries Spotify for those artists' tracks.
- Related artists - similar artists produced by the LLM or Deezer for seed track artists (never from a retired Spotify endpoint).
- Off-brief filler - any track added only to reach the requested count without matching the brief or seeds; forbidden.
- Field-filtered query - a Spotify search query using `genre:`, `artist:` or `year:` syntax, plus user-quoted phrases and the generic catalog fallback only when no structured intent exists.

## Tasks
- [x] **Task 1 — Strict deterministic engine** (`lib/music/intent.ts`, `lib/music/planner.ts`, `lib/music/generate.ts`, `lib/music/lexicon.ts`, `lib/spotify/provider.ts`, `lib/types.ts`, `lib/music/engine.test.ts`). Dependencies: none.
  - Acceptance: `bun test lib/music/engine.test.ts` passes. Red-first tests cover: no unquoted prompt words in queries (e.g. a junk term like "cheesy" is never searched); no `tag:hipster` track query; no plain-text genre fallback in the provider; `80s only` excludes out-of-era tracks strictly; thin pools return fewer than `limit` with a warning and no `popular hits`/unrelated filler; seed artists are queried and artist cap still holds; clean/veto rules still pass; deterministic output unchanged for identical input.
- [x] **Task 2 — Smart match expansion (LLM + Deezer)** (`lib/music/similar.ts` new, `lib/music/text.ts` new, `lib/music/generate-service.ts` new, `lib/music/generate-service.test.ts` new, `lib/music/llm.ts`, `lib/music/planner.ts`, `lib/music/generate.ts`, `app/api/generate/route.ts`, `lib/types.ts`, `lib/music/similar.test.ts`, `lib/music/engine.test.ts`). Dependencies: Task 1.
  - Acceptance: `bun test lib/music` passes. `/api/generate` accepts `smart: boolean` (default true); interprets/plans with `relatedArtists` added as a distinct query group; LLM path returns related artist names from prompt + seed artists; missing key, LLM failure, malformed names and Deezer failure fall back cleanly; Deezer path resolves seed artists (`search/artist` → `artist/{id}/related`) and caps/dedupes names; `smart: false` makes no LLM/Deezer call; `GenerateResult` exposes `match: { mode: "smart" | "local"; source: "llm" | "deezer" | "none"; relatedArtists: number }`.
- [x] **Task 3 — Style system, STYLE.md, shell and landing** (`STYLE.md` new, `app/globals.css`, `app/layout.tsx`, `app/page.tsx`, `components/top-nav.tsx`, `components/sign-in-button.tsx`, `components/sign-out-button.tsx`, `public/logo.svg` optional). Dependencies: none; build order before Task 4.
  - Acceptance: `python3 /Users/zsombor/.agents/skills/product-ui/scripts/plan_check.py STYLE.md --new` exits 0; `bun run typecheck` passes; landing + shell render at 1440×900 and 390×844 without overflow; tokens only in globals.css; no gradients/shadows/glows/borders/dot patterns in changed UI.
- [x] **Task 4 — Create flow with Smart match and remaining screens** (`components/create/create-wizard.tsx`, `components/create/seed-picker.tsx`, `components/create/intent-chips.tsx`, `components/track-row.tsx`, `components/track-player.tsx`, `components/playlist-card.tsx`, `components/playlist-editor.tsx`, `app/(app)/create/page.tsx`, `app/(app)/dashboard/page.tsx`, `app/(app)/playlists/page.tsx`, `app/(app)/playlists/[playlistId]/page.tsx`, `app/(app)/layout.tsx`, `app/(app)/loading.tsx` new). Dependencies: Tasks 2, 3.
  - Acceptance: `bun run typecheck` passes; create flow sends `smart`, renders toggle + match source + warnings + real stats; empty/loading/error/success states exist for generate, publish, library, editor; main flow keyboard-operable; all screens responsive at 390px with 44px targets; no dead code or raw hex in components.
- [x] **Task 5 — Verify, review and log** (`docs/specs/playlist-match-redesign.log.md`, `docs/evidence/playlist-match-redesign/*`). Dependencies: Tasks 1–4.
  - Acceptance: `ACCEPT` exits 0; `bun run build` exits 0; verify captures 1440×900 and 390×844 screenshots of the real running app and records results honestly; code-review findings fixed; log has Cost, Decisions and Resume blocks.

## Verify
ACCEPT: bun test && bun run typecheck && bun run build
Also: `python3 /Users/zsombor/.agents/skills/product-ui/scripts/plan_check.py STYLE.md --new`; browser/check at 1440×900 and 390×844 (`python3 /Users/zsombor/.agents/skills/product-ui/scripts/design_lint.py` + `bun /Users/zsombor/.agents/skills/product-ui/scripts/check.mjs --url …`); manual review of seed + prompt generation with real Spotify data or a documented limitation.

## Open questions
- (none)
