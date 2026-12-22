#!/usr/bin/env bash
# Runs tests/runtime/suite.ts in Node, Bun, Deno and workerd. Run `pnpm build`
# first. BUN and DENO name the programs; missing ones are skipped, unless
# JUKTO_ALL_TOOLS is set.
set -euo pipefail
cd "$(dirname "$0")/.."
reference="$(mktemp)"
trap 'rm -f "$reference"' EXIT
failed=0
node tests/runtime/server-side.ts "$reference" write || failed=1
run() {
  if command -v "$1" >/dev/null; then "$@" tests/runtime/server-side.ts "$reference" || failed=1
  elif [ -n "${JUKTO_ALL_TOOLS:-}" ]; then echo "$1 is not installed" >&2; failed=1
  else echo "skipped $1: not installed"; fi
}
run "${BUN:-bun}"
run "${DENO:-deno}" run -A --no-lock --node-modules-dir=manual
node tools/test-worker.ts "$reference" || failed=1
exit "$failed"
