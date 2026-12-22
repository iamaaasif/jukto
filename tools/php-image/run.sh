#!/usr/bin/env bash
# Runs a command in the PHP test image with php/dompdf as the working directory:
#   PHP=8.1 bash tools/php-image/run.sh vendor/bin/phpunit
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
version="${PHP:-8.3}"
image="jukto-php:$version"
docker image inspect "$image" >/dev/null 2>&1 || docker build -q --build-arg "PHP=$version" -t "$image" "$root/tools/php-image"
exec docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e COMPOSER_CACHE_DIR=/tmp/composer \
  -v "${JUKTO_COMPOSER_CACHE:-$HOME/.cache/jukto-composer}:/tmp/composer" -v "$root:/work" -w /work/php/dompdf ${DOCKER_OPTIONS:-} "$image" "$@"
