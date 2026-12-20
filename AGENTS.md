# AGENTS.md — Crate

## Purpose and reading order
Operating rules for agents working on Crate. Read `README.md` for setup/API/limits, then
`docs/CONTEXT.md`, `docs/decisions.md`, `docs/EXEMPLARS.md`; consult `docs/CONSTRAINTS.md`,
`docs/security.md`, `docs/feature-map.md`, `docs/mistakes.md` and `docs/specs/README.md` as needed.

## Layout
- `app/` pages and `app/api/**` route handlers; `components/` UI; `lib/music/` pure engine
  (`intent`, `interpret`, `llm`, `similar`, `planner`, `generate`, `generate-service`);
  `lib/spotify/` Web API I/O; `lib/auth.ts`, `lib/session.ts`, `lib/creations.ts`, `lib/db.ts`,
  `lib/http.ts`; `scripts/migrate.ts`, `scripts/program-check.sh`; `docs/` trust docs + specs;
  `STYLE.md` UI system; tests colocated as `*.test.ts`.

## Commands
| Command | What it does |
| --- | --- |
| `bun run setup` | Start Postgres via docker compose and run `db:migrate` |
| `bun run doctor` | Read-only env key names, Postgres/tables, hooks check (`--ci` for CI) |
| `bun run dev` | Next.js dev server on `http://127.0.0.1:3000` |
| `bun run lint` | ESLint 9, zero warnings |
| `bun run format` | Prettier 3 write code/config formatting |
| `bun run format:check` | Prettier check (no writes) |
| `bun run typecheck` | `tsc --noEmit` |
| `bun test` | Bun test suite (engine, seams, routes) |
| `bun run build` | Production build |
| `bun run verify` | Full gate: format:check, lint, typecheck, test, build, program-check, doc checks |
| `bun run hooks:install` | Point `core.hooksPath` at `.githooks` |
| `bun run db:migrate` | Idempotent Better Auth + app schema migration |

Use `bun run verify` (or `bash verify.sh`) before claiming done.

## Autonomy and approvals
- Do reversible local work without asking: reads, edits, local tests, formatting, migrations on
  the local dev DB.
- Ask the human before: `git push`, opening/editing/merging a PR, rewriting history or destructive
  git commands, deleting tracked data beyond the spec, changing secrets/env, adding runtime
  dependencies, or starting/stopping shared services. Never push directly to `main`/`master`, and
  never print secrets.

## Engineering rules
- TDD/red-first at the agreed seam: write the failing test first, then change code; never weaken,
  skip or edit an existing assertion to pass.
- **Oracle test freeze**: `lib/music/engine.test.ts`, `lib/music/similar.test.ts` and
  `lib/music/generate-service.test.ts` (47 tests) are byte-identical during hardening. Changing
  them requires a spec decision with a cited clause and final human approval.
- Input validation with zod at route boundaries; server-side Spotify/Deezer/LLM calls have
  bounded timeouts and silent degradation (see `docs/security.md` and `docs/CONSTRAINTS.md`).
- Keep diffs minimal and follow existing patterns (`docs/EXEMPLARS.md`); no drive-by refactors,
  no new runtime deps without approval, no stubs/placeholders/TODO deferrals.
- UI must follow `STYLE.md` (`#1ED760`, dark-only, borderless, no gradients/shadows/glow/blur);
  prove UI flows with product-ui checks at 1440×900 and 390×844.

## Docs and evidence retention
- Durable facts live in `docs/decisions.md` and the trust docs; `docs/program.md` holds active
  spec rows only and must pass `sh scripts/program-check.sh`.
- Finished-loop evidence, session logs, done specs and transient planning docs are stripped from
  the tree when done; git history keeps them. Never name deleted paths literally in living docs.
- Secret and environment rules: never read/print `.env` values; redact tokens/emails; label
  mocked evidence; synthetic users only.

## Stop rules
- Stop and report a blocker (with commands tried and exact output) when tools cannot reach info,
  a needed change is outside owned paths, or a gate fails for reasons outside the task.
- Do not proceed past a failed acceptance check; fix or report it. Do not commit/push/PR unless
  the spec or human says to.

## Verification and output format
- Evidence before claims: report command + exit code (and relevant output), or state "not
  checked". A green build alone is not evidence.
- Final report: `PASS` / `ISSUES` / `BLOCKED`, files changed/removed, exact commands and results,
  open risks. Use `docs/specs/<slug>.log.md` for detailed session record while a spec is active.
