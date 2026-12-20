# Specs

One spec per feature or change, in `docs/specs/<slug>.md`, with a session log in
`docs/specs/<slug>.log.md`. A spec is non-trivial work agreed with the human before code; small
single-edit fixes do not need one.

## Spec template

```markdown
# <Title>

Status: draft | ready | done
Tracker: none | <issue/PR link>

## Change brief
- Problem:
- Current behavior:
- Proposed approach:
- What could break:

## Problem
<the real problem, in plain language>

## Outcome
<observable result; what exists/changes when done>

## Decided
<decisions made; each cites the fact or answer behind it>

## Non-goals
<explicitly out of scope>

## Constraints
<hard limits; cite trust docs when they apply>

## Tasks
<=5 tasks, each with owned paths, dependencies and acceptance>
- [ ] **Task 1 — <name>** (owned: ...). Dependencies: ...
  - steps
  - Acceptance: <checks>

## Verify
ACCEPT: <one shell command that exits 0 when the outcome is met>
Also: <other checks>

## Open questions
- (none) | <questions to resolve with the human>
```

Rules:

- `Status:` must be `ready` or `done` for a spec row in `docs/program.md`; `ACCEPT:` must be a
  single shell command starting at column 0.
- Tasks are ordered and at most five; each names owned paths so waves do not collide.
- Logs record baseline hashes/commands, decisions with reasons, verification commands with exit
  codes and a final `## Resume` when done.
- Record durable decisions also in `docs/decisions.md`; the spec/log is transient.

## Program rows

`docs/program.md` is a living table for active specs only:

```markdown
| feature | spec | wave | owned paths | status |
| --- | --- | --- | --- | --- |
```

- Header and column order are exact; `status` is one of `queued`, `running`, `review`, `done`,
  `blocked`, `human`.
- One row per active spec; `owned paths` are comma-separated; same-wave rows may not overlap.
- `wave` is numeric; features sharing a wave cannot share or nest owned paths.
- Run `sh scripts/program-check.sh` (also part of `verify.sh`) — silent exit 0 when clean, exit 1
  with a named error otherwise.
- Remove a row once the spec is finished and its acceptance is recorded.

## Retention policy

- Transient loop docs — evidence folders/screenshots, finished spec and session logs, planning
  notes, stale program rows — are stripped from the tree when the loop finishes; git history
  keeps them.
- Keep durable facts in the trust docs: `docs/CONTEXT.md`, `docs/CONSTRAINTS.md`,
  `docs/decisions.md`, `docs/security.md`, `docs/EXEMPLARS.md`, `docs/feature-map.md`,
  `docs/mistakes.md`.
- Active spec + log remain until the work lands; then set `Status: done`, record verification in
  the log, and strip both. Never delete truth without moving the durable decision first.
