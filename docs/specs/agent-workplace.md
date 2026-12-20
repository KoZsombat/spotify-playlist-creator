# Agent-trust workplace hardening

Status: ready
Tracker: none

## Change brief
- Problem: Crate has a passing test/typecheck/build baseline but no trusted agent workplace — no operating rules, lint/format, one verify gate, doctor, CI, or hooks — and finished-loop docs/evidence still clutter the repo.
- Current behavior: The working work is isolated on `spec/playlist-match-redesign` above `main`; agents must dig through transient docs to learn commands and constraints; only 47 music-engine tests exist; `docs/evidence`, the done spec/log and a stale program row remain as session artifacts.
- Proposed approach: Fast-forward local `main` to the current branch, work on `spec/agent-workplace`; extract durable decisions, strip transient docs, add trust docs + ESLint 9/Prettier + doctor/`verify.sh`/hooks/CI + 8 focused test files; leave push, PR and merge untouched.
- What could break: One formatting pass and zero-warning lint can create a broad diff (guarded by frozen 47 tests, typecheck and build); removing evidence/docs loses in-repo proof (facts move to `docs/decisions.md`, history stays in git); new devDependencies and DB-backed doctor/CI add setup friction; fresh clone must pass without real secrets.

## Problem
The project has working code and 47 passing music-engine tests on `spec/playlist-match-redesign`, but no repeatable agent workplace: trust docs, lint/format gates, one verify command, doctor, CI, hooks, and tests for untested seams/routes are missing, while finished-loop evidence, spec/log and program artifacts remain in `docs/`.

## Outcome
- `main` contains the finished `spec/playlist-match-redesign` baseline locally; this spec's work lives on local `spec/agent-workplace` with no push, PR or merge.
- `docs/` contains only the trust-doc set (`CONTEXT.md`, `CONSTRAINTS.md`, `security.md`, `decisions.md`, `EXEMPLARS.md`, `feature-map.md`, `mistakes.md`, `program.md`, `specs/README.md`, plus the active spec/log); `README.md` and `STYLE.md` stay and have no stale links; `docs/workplace-plan.md` is removed at the end.
- `bun run lint` (ESLint 9, zero warnings), `bun run format:check` (Prettier 3), `bun run typecheck`, `bun run test`, `bun run build`, and `bash verify.sh` all exit 0; `bun run doctor` validates env names (never values), Postgres + migrated tables, and hooks; `.githooks/` are installed and `.github/workflows/ci.yml` defines the Postgres-backed CI gate with stub env.
- Eight new focused test files cover the untested pure seams and route wrappers; the original 47 oracle tests are byte-identical; a fresh clone with stub env passes `bun install --frozen-lockfile`, `bun run db:migrate`, `bun run hooks:install`, `bun run doctor`, and `bash verify.sh`.
- `ACCEPT` exits 0.

## Decided
- Branch: fast-forward local `main` to `spec/playlist-match-redesign`, then create and work on `spec/agent-workplace`; no push, PR or merge.
- Docs strip: delete `docs/evidence/` (all 16 files including `live-generation.txt`), delete done spec + log (`docs/specs/playlist-match-redesign.md`, `.log.md`), rewrite `docs/program.md` to a living zero-row table, keep `README.md`/`STYLE.md`, remove `docs/workplace-plan.md` in the final task; durable facts live in `docs/decisions.md` and the spec log; no `docs/audit.md`.
- Tooling: add devDependencies `eslint@^9`, `@eslint/eslintrc@^3`, `eslint-config-next@15.5.29`, `prettier@^3`; FlatCompat config extending `next/core-web-vitals` + `next/typescript`; `lint` runs `eslint . --max-warnings=0`; Prettier `printWidth 100`, double quotes, semicolons, trailing commas; formatting touches code/config only (docs, README, STYLE, lockfile ignored).
- Gates: `scripts/doctor.ts` (including `--ci`), `verify.sh` (format:check, lint, typecheck, test, build, program-check, trust-doc presence and stale-link checks), `.githooks/pre-commit` + `pre-push`, `hooks:install`, GitHub Actions CI with Postgres 17 service and non-secret stub env; no Playwright in CI.
- Tests: 8 new files — `lib/http.test.ts`, `lib/spotify/market.test.ts`, `lib/spotify/dto.test.ts`, `lib/music/interpret.test.ts` (covers `interpret.ts` + `llm.ts` extraction/fallback), `app/api/generate/route.test.ts`, `app/api/health/route.test.ts`, `app/api/library/playlists/route.test.ts`, `app/api/playlists/route.test.ts`; mocked/injected fetch only, no external services. Existing 3 test files (47 tests) are the frozen oracle.
- Exemplar: route -> service -> test seam -> `app/api/generate/route.ts`, `lib/music/generate-service.ts`, `lib/music/generate-service.test.ts`; wizard UI -> `components/create/create-wizard.tsx`; tokens/style -> `app/globals.css`, `STYLE.md`.
- Exemplar: workplace docs/gates -> none, asked (no existing AGENTS/verify/lint config in repo; plan and answers define them).

## Non-goals
- No runtime dependency upgrades or new runtime packages; no UI feature/behavior changes beyond formatting and an optional injected-fetch seam in `interpret.ts`/`llm.ts` with identical production defaults.
- No Playwright/browser suite in CI; UI proof stays per-task (1440×900 + 390×844 product-ui checks).
- No coverage threshold, no deployment/Docker/Launchpad changes, no new app routes, no Smart-match/generator behavior changes.
- No git history rewriting, no pushing, no PR creation, no merging `spec/agent-workplace` into `main`.

## Constraints
- The 3 oracle test files must stay byte-identical (`git hash-object` recorded at Task 1); any change is a spec decision with a cited clause.
- Never read, print or commit `.env` values; CI uses non-secret stub env only; synthetic/sanitized evidence only.
- Spotify/LLM/Deezer calls are never made by tests or CI; tests use fakes/injected fetch; Postgres is the only CI service.
- `verify.sh` must run from the repo root, use `set -euo pipefail`, not mutate `bun.lock`, and pass with local env + local Postgres; `doctor` prints names/remediation only, never values.
- Zero ESLint warnings; the only allowed rule adjustment is `@next/next/no-img-element` for Spotify album art, documented in `eslint.config.mjs`; Prettier runs once on code/config, not docs.
- Docs deletion uses `git rm`; `README.md`, `STYLE.md`, `scripts/program-check.sh`, `scripts/migrate.ts` remain; `.env` and build outputs remain ignored.
- Task order is fixed: baseline/docs -> tooling -> gates/CI -> tests -> fresh-clone/final cleanup/correction.

## Vocabulary
- Oracle tests — the 3 existing `lib/music/*.test.ts` files (47 tests), frozen byte-for-byte while hardening.
- Verify gate — the single `bash verify.sh` command running format check, lint, typecheck, test, build, program check and doc hygiene.
- Doctor — `bun run scripts/doctor.ts`, read-only environment/database/hook check printing PASS/FAIL and remediation without secret values.
- Trust docs — `AGENTS.md` plus the `docs/` set in Outcome; living workplace references agents must read before working.
- Transient loop docs — finished evidence/screenshots, done spec/log, workplace plan and stale program tables; stripped from the tree with history kept in git.

## Tasks
- [x] **Task 1 — Land baseline, freeze oracle, strip transient docs, write trust docs** (owned: git branch setup, `docs/**` except `docs/workplace-plan.md` deletion, `AGENTS.md`, `README.md`, `STYLE.md`). Dependencies: none.
  - Fast-forward local `main` to `spec/playlist-match-redesign`; create `spec/agent-workplace`; record baseline commit + oracle test file hashes + `bun run test` (47/0), `bun run typecheck`, `bun run build` exit codes in `docs/specs/agent-workplace.log.md`.
  - Create `docs/decisions.md` first (stack, auth, Spotify Feb 2026 limits, query hygiene/year filter/no filler, Smart match 4 s phases + Deezer fallback, exact artist validation, UI system). `git rm -r docs/evidence`; `git rm docs/specs/playlist-match-redesign.md docs/specs/playlist-match-redesign.log.md`; rewrite `docs/program.md`; create `docs/CONTEXT.md`, `docs/CONSTRAINTS.md`, `docs/security.md`, `docs/EXEMPLARS.md`, `docs/feature-map.md`, `docs/mistakes.md`, `docs/specs/README.md`, `AGENTS.md` (≤100 lines); update `STYLE.md` refs and `README.md` Docs/Scripts sections.
  - Acceptance: oracle hashes unchanged; required trust files exist; `sh scripts/program-check.sh` exits 0; `rg -n 'docs/evidence|docs/specs/playlist-match-redesign|playlist-match-redesign.log' README.md STYLE.md AGENTS.md docs --glob '!docs/workplace-plan.md' --glob '!docs/specs/agent-workplace*.md'` has no matches; `bun run test && bun run typecheck` exit 0.
- [x] **Task 2 — Lint/format tooling and formatting baseline** (owned: `package.json`, `bun.lock`, `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, code/config files formatted). Dependencies: Task 1.
  - `bun add -d eslint@^9 @eslint/eslintrc@^3 eslint-config-next@15.5.29 prettier@^3`; add FlatCompat `eslint.config.mjs` with ignores and documented `no-img-element` handling; add Prettier config/ignore; add scripts `lint`, `format`, `format:check`; run `bun run format` once and fix every lint error/warning without weakening tests.
  - Acceptance: `bun run format:check && bun run lint && bun run typecheck && bun test` exit 0; oracle hashes unchanged; `bun run build` exits 0.
- [x] **Task 3 — Doctor, verify gate, hooks and CI** (owned: `scripts/doctor.ts`, `verify.sh`, `.githooks/pre-commit`, `.githooks/pre-push`, `.github/workflows/ci.yml`, `package.json` scripts `doctor`/`verify`/`hooks:install`, executable bits). Dependencies: Task 2.
  - Implement `doctor.ts` checks (`--ci` supported, env key presence without printing values, Postgres `SELECT 1`, `user`/`session`/`app_playlist` tables, `core.hooksPath == .githooks`, Bun ≥ 1.3, `node_modules`, remediation messages). Implement `verify.sh` with the gates + required trust-doc existence + stale-link grep across `README.md`, `STYLE.md`, `AGENTS.md` and trust docs (excluding `docs/workplace-plan.md` while present and `docs/specs/agent-workplace*`). Add hooks, `bun run hooks:install`, and CI workflow with Postgres 17 service + 64-char dummy secret and stub env, running install, `db:migrate`, `doctor --ci`, `verify.sh`.
  - Acceptance: `bun run doctor` exits 0; `bash verify.sh` exits 0; `[ "$(git config --get core.hooksPath)" = ".githooks" ]`; `ruby -ryaml -e 'YAML.load_file(".github/workflows/ci.yml")'` exits 0 (or report unavailable); hooks executable (`test -x .githooks/pre-commit -a -x .githooks/pre-push`).
- [x] **Task 4 — Focused tests for pure seams and route wrappers** (owned: new test files `lib/http.test.ts`, `lib/spotify/market.test.ts`, `lib/spotify/dto.test.ts`, `lib/music/interpret.test.ts`, `app/api/generate/route.test.ts`, `app/api/health/route.test.ts`, `app/api/library/playlists/route.test.ts`, `app/api/playlists/route.test.ts`; minimal optional fetch seam in `lib/music/interpret.ts`/`lib/music/llm.ts`). Dependencies: Task 2.
  - Cover: parseJson/jsonError; market mapping + env fallback; DTO mapping edge cases; heuristic + LLM extraction/malformed/keyless fallback with fake fetch; generate route 400/auth-error/200 passing default `smart` and returning `match`+warnings; health shape; library/playlists routes auth failure, validation, upstream error mapping. Restore module mocks after each test; no network/DB in tests; behavior-first assertions only.
  - Acceptance: `bun test` exits 0 with all 8 new files present and 47 oracle tests unchanged/hashes identical; `bun run lint && bun run format:check && bun run typecheck` exit 0; `bun test` needs no network/Postgres.
- [ ] **Task 5 — Fresh-clone verification, final cleanup and log** (owned: `docs/workplace-plan.md` removal, `docs/specs/agent-workplace.log.md`, any final doc corrections). Dependencies: Tasks 1–4.
  - Ensure local Postgres is up (`bun run db:up` if needed). Run ACCEPT `bun run doctor && bash verify.sh`; clone branch to `/tmp/crate-fresh` (`git clone --branch spec/agent-workplace . /tmp/crate-fresh`), `bun install --frozen-lockfile`, write stub `.env` with random dummy secret + `DATABASE_URL=postgres://playlist:playlist@127.0.0.1:5433/playlist_creator`, run `bun run db:migrate`, `bun run hooks:install`, `bun run doctor`, `bash verify.sh`; fix any gap in place; remove `docs/workplace-plan.md`; record commands/exit codes + final `## Resume` in `docs/specs/agent-workplace.log.md`; set spec Status done.
  - Acceptance: ACCEPT exits 0; fresh-clone commands exit 0; `test ! -e docs/workplace-plan.md`; `git status --short` clean on `spec/agent-workplace`; no push/PR/merge commands run.

## Verify
ACCEPT: bun run doctor && bash verify.sh
Also: oracle test hashes unchanged; `sh scripts/program-check.sh`; `ruby -ryaml -e 'YAML.load_file(".github/workflows/ci.yml")'`; `find docs -type f | sort` equals the trust-doc set plus active spec/log; fresh clone run recorded in log; `git status --short` clean; no push/PR/merge.

## Open questions
- (none)
