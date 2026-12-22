#!/usr/bin/env bash
# Runs a command in the pinned test image, with this repository mounted.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
image="${JUKTO_CI_IMAGE:-jukto-ci:local}"
docker image inspect "$image" >/dev/null 2>&1 || docker build -t "$image" "$root/tools/ci-image"
exec docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e JUKTO_ALL_TOOLS=1 -v "$root:/work" -w /work "$image" "$@"
