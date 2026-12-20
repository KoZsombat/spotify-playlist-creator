#!/usr/bin/env bash
set -euo pipefail

ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
cd "$ROOT"

REQUIRED_DOCS=(
  AGENTS.md
  README.md
  STYLE.md
  docs/CONTEXT.md
  docs/CONSTRAINTS.md
  docs/security.md
  docs/decisions.md
  docs/EXEMPLARS.md
  docs/feature-map.md
  docs/mistakes.md
  docs/program.md
  docs/specs/README.md
)

for path in "${REQUIRED_DOCS[@]}"; do
  if [ ! -f "$path" ]; then
    echo "verify: missing required trust doc: $path" >&2
    exit 1
  fi
done

STALE_PATTERN='docs/evidence|docs/specs/playlist-match-redesign|playlist-match-redesign\.log'
DOC_FILES=(README.md STYLE.md AGENTS.md)
for path in docs/*.md; do
  [ -f "$path" ] || continue
  case "$path" in
    docs/workplace-plan.md) continue ;;
  esac
  DOC_FILES+=("$path")
done
DOC_FILES+=(docs/specs/README.md)

stale_matches=""
for path in "${DOC_FILES[@]}"; do
  if [ ! -f "$path" ]; then
    continue
  fi
  matches="$(grep -H -n -E "$STALE_PATTERN" "$path" || true)"
  if [ -n "$matches" ]; then
    stale_matches="${stale_matches}${matches}"$'\n'
  fi
done
if [ -n "$stale_matches" ]; then
  echo "verify: stale doc links found:" >&2
  printf '%s' "$stale_matches" >&2
  exit 1
fi

bun run format:check
bun run lint
bun run typecheck
bun run test
bun run build
sh scripts/program-check.sh
