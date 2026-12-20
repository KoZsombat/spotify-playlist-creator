# Mistakes and gates

Each repeated mistake becomes the strongest gate that prevents it: architecture, type, lint,
test, then docs. Add the lesson and the gate here.

| Lesson | Gate / guardrail |
|---|---|
| Spotify's `artist:` search is fuzzy (`artist:"Lush"` also returns "Lush Lotus") | Exact normalized artist-name validation on `artist:` results in `lib/music/generate.ts`; oracle test in `similar.test.ts`/`engine.test.ts`; note in `docs/CONSTRAINTS.md`. |
| Open-ended years like `2015+` were being interpreted too loosely | Parser maps `2015+`/`onwards` to `[2015, 2026]`, `before X` to `[1950, X-1]`, single year to `±1`; strict `year:` filters in `planner.ts`/`generate.ts`; engine tests cover era enforcement. |
| Adding tracks outside the brief to hit the requested count | Never add off-brief filler; short pools return fewer tracks with a warning in `stats.warnings`; oracle tests; stated in README and `docs/CONSTRAINTS.md`. |
| `tag:hipster` is invalid for Spotify track search | Never use `tag:` filters; use only `genre:`, `artist:`, `year:` and quoted phrases; documented in `planner.ts` comments and `docs/CONSTRAINTS.md`. |
| Spotify search caps (10 results/page, 100 hits/query) and retired endpoints were assumed larger/available | Client paginates search with `offset` and playlist items with `/playlists/{id}/items` (50/page); no recommendations/related-artists/audio features/batch calls; documented in README and `docs/CONSTRAINTS.md`. |
| Reading or printing `.env` values accidentally | Never read/print `.env*`, keys or credentials; doctor/scripts print key names only; tests/CI use non-secret stubs; `docs/security.md` incident path (stop, remove, rotate, log here). |
| Mocked browser/API evidence presented as live proof | Label mocked responses/fixtures explicitly; use synthetic users only; no emails/cookies/tokens in evidence; redaction rules in `docs/security.md`. |
| Finished-loop artifacts kept in the tree and stale links left behind | Strip evidence, done spec/log and transient planning docs when the loop ends; durable facts live in `docs/decisions.md`; `verify.sh` runs a stale-link grep over README, STYLE, AGENTS and trust docs. Do not name deleted paths literally in living docs. |
| `docs/program.md` rows drifted from specs/paths | `sh scripts/program-check.sh` requires the exact 5-column header, ready/done spec with `ACCEPT:`, numeric wave and no same-wave owned-path overlap; `verify.sh` runs it. |
| Oracle tests were edited alongside fixes | 3 baseline oracle files (47 tests) frozen byte-identical during hardening; hash check in spec log/acceptance; later additive remote-main tests recorded in the spec log before merging. |
| Branched from a stale local base without checking `origin/main` | Run `git fetch origin && git log --oneline HEAD..origin/main` before branching or opening a PR; sync remote main features into the branch, preserve both behaviors, rerun `bun run format && bun run lint && bun run typecheck && bun test && bash verify.sh` before pushing. |
