# playlist-match-redesign log

budget: standard
panel: 1 reviewer (code-review fallback: orchestrator reads diff; model family single)

## Decisions

Matching approach -> LLM Smart match + keyless Deezer related-artists fallback, plus strict deterministic engine | user answered ask form (llm_deezer) + docs/specs/playlist-match-redesign.md | yes
Redesign style -> dark-only comfortable density, main #1ED760, no borders/gradients/shadows/glows/dot patterns, refs Linear/Vercel/Spotify desktop, whole-app rebuild-from-facts | user answered ask form (green, Dark comfortable, style text) | yes
Query hygiene -> prompt keywords never unquoted; field filters + user-quoted phrases; generic fallback only when no structured intent; no short-list filler | spec clause + lib/music/planner.ts:67-100 | yes
Exemplar: create flow -> components/create/create-wizard.tsx
Exemplar: generator -> lib/music/generate.ts
Exemplar: playlist editor -> components/playlist-editor.tsx
Split-build: not run (one model family available); tdd red-first in main context

## Cost Task 1
budget: standard
panel: 0 (orchestrator validation; split-build not run — one model family)
tokens: not measured
wall: not measured

## Decisions
Keyword extraction -> prompt quotes only; unquoted leftovers never become search queries | lib/music/intent.ts + engine.test.ts red/green | yes
Query groups -> seed, genre, keyword, era, fallback; language market only; no tag:hipster track queries; no plain-text genre fallback | lib/music/planner.ts, lib/spotify/provider.ts, engine.test.ts 18 pass | yes
Short pools -> cap relaxation over matched candidates only, return fewer + deterministic warnings; no fallback filler | lib/music/generate.ts, engine.test.ts | yes

## Cost Task 2
budget: standard
panel: 0 (orchestrator validation; split-build not run — one model family)
tokens: not measured
wall: not measured

## Cost Task 3
budget: standard
panel: 0 (orchestrator validation; split-build not run — one model family)
tokens: not measured
wall: not measured

## Decisions
Smart match -> LLM chat-completions first when LLM_API_KEY set, keyless Deezer related-artists fallback when absent/failed; smart false skips both; never throws | lib/music/similar.ts + similar.test.ts 17 tests + engine.test.ts; `bun test lib/music` 38 pass | yes
Related artists -> separate query group after seed (cap 6, weight 1.2), +0.6 score below seed +0.85; API returns match { mode, source, relatedArtists } | lib/music/planner.ts, generate.ts, app/api/generate/route.ts | yes
Design direction -> wholesale rebuild-from-facts, dark-only comfortable, #1ED760 main, tonal colour mode (no golden-angle red), live parser ledger on landing, borderless surfaces/spacing | STYLE.md; plan_check OK; design_lint 8 files 0 failures/0 warnings | yes
Border removal -> replaced landing divide-y/border-t with spacing and per-row surface tokens after Task 3 worker left 4 divider usages | app/page.tsx grep + design_lint | yes

## Resume
branch: spec/playlist-match-redesign
last green: `bun test lib/music && bun run typecheck` -> 38 pass / 0 fail, tsc exit 0 (Tasks 1-2); `plan_check.py STYLE.md --new` OK; design_lint 0 failures (Task 3)
next: browser-verify landing at 1440/390, then Task 4 — create flow with Smart match + remaining screens
open: none
