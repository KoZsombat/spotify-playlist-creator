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

## Cost Task 4
budget: standard
panel: 0 (two parallel UI workers + orchestrator integration; split-build not run — one model family)
tokens: not measured
wall: not measured

## Decisions
Task 4 split -> two parallel workers with disjoint files (CreateFlowUI: create wizard/seed picker/chips/track row/player/create page; LibraryUI: playlist card/editor/dashboard/playlists/detail/layout/loading) | git commits + typecheck 0; design_lint 13 files 0 failures; Playwright run | yes
Smart match UI -> checkbox default on sent as smart; honest match source line (local / language model / related-artist lookup / none), stats warnings with recovery guidance, 6-row generating skeleton, named status, retry preserving inputs | create-wizard.tsx + Playwright payload capture smart true then false | yes
Mobile pass -> step changes scroll wizard into view (scroll-mt-24), track rows hide duration below sm and give 44px title links, dashboard section links 44px on mobile, library load failure cached with honest helper | Playwright 390px report2: overflow 0, unnamed 0, only wrapped 16px checkbox inputs flagged; screenshots viewed | yes
Duplication/copy fixes -> removed duplicate IntentChips from wizard aside; removed unsourced "takes about a minute" dashboard claim; removed LLM_API_KEY from user copy; step copy matches field-filter planner | grep + screenshots | yes

## Review panel
panel: 2 reviewers, 1 family (cross-family not met) — reviewer-a Standards, reviewer-b Spec; model family single (deepseek)
tokens: unavailable (runtime does not expose subagent tokens)
wall: unavailable (runtime does not expose subagent wall to parent)
Standards findings: README drift (tag:hipster/deep cut), /api/generate route untested, duplicated normalizeName/dedupe, dead `_targetTracks`, dead border/faint tokens, unsanitised quotes in artist/genre search fields, ~30s worst-case expansion latency, substring excludeArtists over-filter (judgment: some temperature/prompt assertions pin tuning).
Spec findings: era-only brief emitted uncaught fallback queries, empty Spotify pool threw instead of returning warning, route contract untested, seed artists capped at 6 despite 8 UI picks; accepted gaps: seeds bypass isAllowed, LLM artist names not Spotify-verified, Deezer latency (addressed by shared deadline).
Fix pass: README updated for Smart match + strict queries; planner now year-filters era-only briefs, sanitises quoted fields, caps seeds at 8, drops dead `_targetTracks`; generator returns empty+warnings instead of throwing, uses shared text helpers; similar uses shared 6s deadline for LLM+Deezer, exact excluded-artist matching, shared text helpers, seed cap 8; new generate-service schema/orchestration tested at route contract layer (44 tests); UI handles zero-result result state with recovery actions; dead border/faint tokens removed; landing/STYLE copy mentions Smart match.
Re-review round 2 (ReviewerStandards): 8 of 9 findings resolved; carried judgment: some test assertions pin request tuning (temperature/model/weights). New finding: shared 6s signal meant an LLM timeout aborted Deezer too, contradicting "any LLM failure" fallback; fixed by giving LLM 4s and Deezer 4s separate signals (at most 8s total, each ≤6s per spec); README/STYLE/log wording updated; `bun test lib/music` 44 pass + typecheck OK + plan_check OK.
Re-review checks: `bun test` 44 pass, `bun run typecheck` OK, `plan_check` OK, `design_lint` 0 failures; ACCEPT + prod evidence re-run (Task 5).

## Cost Task 5
budget: standard
panel: 2 reviewers, 1 family (cross-family not met: model family single — deepseek); tokens: unavailable/not measured; wall: unavailable/not measured
tokens: not measured
wall: not measured

## Decisions
Review fix pass -> README sync; era-only year filters; zero-pool warning/UI recovery; route schema + orchestration service tests; seed cap 8; sanitized quoted fields; shared text helpers; 4s LLM + 4s Deezer separate deadlines so fallback survives LLM timeout; exact excluded-artist match; dead tokens/param removed; planner precedence test pinned | ReviewerStandards + ReviewerSpec round-2 replies (all prior findings resolved; one timeout finding fixed; precedence pinned by test) + 45 tests | yes
Evidence -> production build screenshots at 1440x900 and 390x844 (landing, dashboard, playlists, create steps/results/created/empty); generate/publish/library responses mocked in browser flows and labeled; real unlinked-account API error states verified separately; synthetic user 'Alex Parker' / 'listener'; no secrets/emails in artifacts | docs/evidence/playlist-match-redesign/ | yes

## Verify
- ACCEPT: `bun test && bun run typecheck && bun run build` -> exit 0 (45 pass / 0 fail across 3 files; tsc clean; Next build 17 routes)
- plan_check.py STYLE.md --new -> OK (new)
- design_lint.py (20 files) -> 0 failures, 0 warnings
- check.mjs --url http://127.0.0.1:3000/ (prod, dark) -> desktop 1440x900 ok, mobile 390x844 ok
- Playwright prod flows (20 states) -> overflow 0, unnamed controls 0, h1=1, console errors 0; smart payload true then false; publish payload includes 3 trackIds + intent; zero-result probe shows recovery actions + disabled publish
- Unverified gaps: live Spotify library/editor populated state and real LLM/Deezer network calls (tests use injected fakes; synthetic session has no linked Spotify account; Deezer contract not called live); TrackPlayer live embed playback not exercised in browser.

## Live proof (user asked for proof)
- Ran real Spotify client-credentials generation (no user auth) with the deployed env via `bun -e`: `spotifyConfigured=true`, `llmKeyPresent=false`.
- Scenario 1 "80s rock and pop for a night drive": queries `genre:"rock" year:1980-1989`, `genre:"pop" year:1980-1989`; 165 candidates; 20 tracks, all release years 1980-1989 (a-ha, Tears For Fears, Guns N' Roses, TOTO, The Cure...).
- Scenario 2 seeds (Slowdive "Alison", Beach House "Space Song") + "dreamy shoegaze and slow indie for reading in the rain": Smart match source=deezer with 9 related artists; 10 queries; 372 candidates; 20 tracks, 16/20 by exact seed/related artists (Slowdive, Cocteau Twins, Mazzy Star, Beach House, The Radio Dept., my bloody valentine, Tamaryn, Current Joys) and no fuzzy bogus artists.
- Live run exposed and fixed two defects before recording proof: Spotify's `artist:` filter is fuzzy (`artist:"Lush"` returned Lush Lotus / Lush Waves Creators / Low White Noise Mode) -> QueryPlan.artist + generator drops non-exact artist matches (test added); year parser treated "2015+" as 2014-2016 -> open-ended range [2015, 2026] (test added).
- Scenario 3 "synthwave, 80s only": Spotify returns 0 for `genre:"synthwave" year:1980-1989`; engine returns 0 tracks with "Only 0 of 20 matching tracks were found; off-brief filler was not added." (honest strict behavior, no filler).
- Raw output saved at `docs/evidence/playlist-match-redesign/live-generation.txt`. Remaining quality note: Spotify's `genre:` field results are noisy (Scenario 2's 4 non-anchor tracks came from genre queries: Nirvana, The Marías, Witherspoon); Smart match anchors dominate 16/20. Live LLM path still unverified because no LLM_API_KEY is configured; Deezer fallback proved live.

## Resume
branch: spec/playlist-match-redesign
last green: `bun test && bun run typecheck && bun run build` -> exit 0 (47 tests, 3 files; prod build OK); plan_check OK; design_lint 20 files 0/0; check.mjs 1440/390 ok; Playwright 20 states 0 overflow/unnamed/errors; live Spotify generation saved
next: user chose to keep everything local — branch spec/playlist-match-redesign committed, not pushed and no PR opened; when asked to ship, push branch and open PR with docs/evidence table; human review of Spotify auth/scopes + live LLM/Spotify paths before merge
open: none
