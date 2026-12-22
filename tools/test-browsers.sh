#!/usr/bin/env bash
# Runs tools/test-browsers.ts in Playwright's container, which has all three browsers.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
version="$(node -p "require('$root/node_modules/playwright/package.json').version")"
exec docker run --rm --init --ipc=host -u "$(id -u):$(id -g)" -e HOME=/tmp -e JUKTO_KEEP -v "$root:/work" -w /work \
  "mcr.microsoft.com/playwright:v$version-noble" node "${JUKTO_BROWSER_SCRIPT:-tools/test-browsers.ts}" "$@"
