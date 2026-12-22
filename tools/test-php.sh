#!/usr/bin/env bash
# Tests php/dompdf with a real Jukto server, in one or more PHP versions:
#   bash tools/test-php.sh            # 8.3
#   bash tools/test-php.sh 8.1 8.6
# Set DOMPDF=3.1.1 for another version of dompdf. Composer refuses to install old
# ones because of security advisories; this turns that off, for the test only.
set -euo pipefail
cd "$(dirname "$0")/.."
port="${JUKTO_TEST_PORT:-18787}"
export JUKTO_TOKEN="test-token-$$"
JUKTO_PORT="$port" JUKTO_REQUESTS_PER_MINUTE=1000000 node --import ./tools/alias.mjs packages/server/src/cli.ts &
server=$!
work="$(mktemp -d)"
trap 'kill "$server" 2>/dev/null || true; rm -rf "$work"' EXIT
for _ in $(seq 100); do curl -sf "http://127.0.0.1:$port/healthz" >/dev/null && break; sleep 0.1; done

failed=0
for version in "${@:-8.3}"; do
  # Every version gets its own dependencies; the repository stays as it is.
  copy="$work/$version"
  mkdir -p "$copy/php/dompdf"
  cp -r corpus "$copy/corpus"
  cp -r fonts "$copy/fonts"
  mkdir -p "$copy/tools" && cp -r tools/ucd "$copy/tools/ucd"
  cp -r php/dompdf/{src,tests,composer.json,phpunit.xml.dist} "$copy/php/dompdf/"
  mkdir -p "$HOME/.cache/jukto-composer"
  docker image inspect "jukto-php:$version" >/dev/null 2>&1 ||
    docker build -q --build-arg "PHP=$version" -t "jukto-php:$version" tools/php-image
  docker run --rm --network host -u "$(id -u):$(id -g)" -e HOME=/tmp -e COMPOSER_CACHE_DIR=/tmp/composer \
    -e FUZZ_RUNS -e FUZZ_SEED \
    -e "JUKTO_TEST_SERVER=http://127.0.0.1:$port" -e "JUKTO_TEST_TOKEN=$JUKTO_TOKEN" \
    -v "$HOME/.cache/jukto-composer:/tmp/composer" -v "$copy:/work" -w /work/php/dompdf "jukto-php:$version" \
    sh -c "${DOMPDF:+composer config policy.advisories.block false &&} composer update -q --no-interaction --no-progress --ignore-platform-req=php+ ${DOMPDF:+--with dompdf/dompdf:$DOMPDF} &&
      php vendor/bin/phpunit --colors=never &&
      php tests/draw-corpus.php /work/http.pdf && env -u JUKTO_TEST_SERVER php tests/draw-corpus.php /work/ffi.pdf" >"$work/$version.log" 2>&1 &
  pids="${pids:-} $version:$!"
done
for entry in $pids; do
  version="${entry%%:*}"
  if wait "${entry##*:}"; then status=ok; else status=FAILED; failed=1; fi
  echo "PHP $version${DOMPDF:+, dompdf $DOMPDF}: $status, $(grep -E '^(OK|Tests:)' "$work/$version.log" || true)"
  if [ "$status" = ok ]; then
    # tests/adapters.test.ts compares these with the golden images.
    mkdir -p .corpus-pdfs
    for mode in ffi http; do cp "$work/$version/$mode.pdf" ".corpus-pdfs/dompdf-$mode-$version.pdf"; done
  fi
  if [ "$status" = FAILED ]; then head -c 6000 "$work/$version.log"; fi
done
exit "$failed"
