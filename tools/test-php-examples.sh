#!/usr/bin/env bash
# Runs the PHP examples with this repository's jukto/dompdf, once with FFI and
# once with a server, and the PHP code in the documentation:
#   bash tools/test-php-examples.sh [php version]
# The Laravel one creates a new application, which needs the network.
set -euo pipefail
cd "$(dirname "$0")/.."
version="${1:-8.4}"
port="${JUKTO_TEST_PORT:-18789}"
export JUKTO_TOKEN="test-token-$$"
JUKTO_PORT="$port" node --import ./tools/alias.mjs packages/server/src/cli.ts >/dev/null &
server=$!
work="$(mktemp -d)"
trap 'kill "$server" 2>/dev/null || true; rm -rf "$work"' EXIT
mkdir -p .example-pdfs "$HOME/.cache/jukto-composer" "$work/package"
cp -r examples/plain-php examples/laravel "$work/"
mkdir "$work/fonts"
cp fonts/NotoSans{,Bengali}-Regular.ttf "$work/fonts/"
cp -r php/dompdf/{src,composer.json} "$work/package/"
node tools/docs-snippets.ts php "$work/snippets"
cp tests/support/woocommerce.php "$work/"
docker image inspect "jukto-php:$version" >/dev/null 2>&1 ||
  docker build -q --build-arg "PHP=$version" -t "jukto-php:$version" tools/php-image

cat > "$work/run.sh" <<'RUN'
set -eu
# A path repository, because the package is not published yet.
local_package() {
  composer config repositories.jukto '{"type": "path", "url": "/work/package", "options": {"symlink": false, "versions": {"jukto/dompdf": "0.1.0"}}}'
}
expect() {
  file="$1"
  shift
  qpdf --check "$file" >/dev/null
  text="$(pdftotext -layout "$file" -)"
  for wanted in "$@"; do
    case "$text" in *"$wanted"*) ;; *) echo "$file does not contain \"$wanted\": $text" >&2; exit 1 ;; esac
  done
  case "$(pdffonts "$file")" in *+NotoSansBengali-Regular*) ;; *) echo "$file is not drawn by Jukto" >&2; exit 1 ;; esac
}

cd /work/plain-php
local_package
composer install -q --no-interaction
php invoice.php > /work/php-ffi.pdf
php -d ffi.enable=false invoice.php > /work/php-http.pdf
for mode in ffi http; do expect "/work/php-$mode.pdf" 'সুন্দরবনের খাঁটি মধু' 'কুষ্টিয়া' '৳ ৬,৩৫০'; done
echo "ok  plain-php"

# The code in the documentation, next to an installed vendor directory.
cd /work/plain-php
cp /work/fonts/*.ttf .
cp fonts/NotoSansBengali-Regular.ttf NotoSerifBengali-Regular.ttf
for snippet in /work/snippets/*.php; do
  name="$(basename "$snippet")"
  rm -f invoice.pdf
  case "$name" in
    # Continues code of its README: only the setup is missing.
    *.readme-dompdf.php)
      { echo '<?php use Dompdf\Dompdf; use Jukto\Dompdf\Jukto; use Jukto\Dompdf\JuktoCanvas; require "vendor/autoload.php";'
        cat "$snippet"
        echo '$dompdf->render(); file_put_contents("invoice.pdf", $dompdf->output());'; } > snippet.php ;;
    # An entry of a configuration array.
    *.entry.php) { echo '<?php return ['; cat "$snippet"; echo '];'; } > snippet.php ;;
    # WordPress itself is replaced by the few functions the plugin calls.
    *.woocommerce.php) { cat /work/woocommerce.php; tail -n +2 "$snippet"; echo 'try_the_plugin();'; } > snippet.php ;;
    *) cp "$snippet" snippet.php ;;
  esac
  php -d error_reporting=-1 -d display_errors=stderr snippet.php 2>/work/errors.log || { echo "$name:" >&2; cat /work/errors.log >&2; exit 1; }
  if [ -s /work/errors.log ]; then echo "$name:" >&2; cat /work/errors.log >&2; exit 1; fi
  if grep -q file_put_contents snippet.php; then expect invoice.pdf 'চালান'; fi
done
echo "ok  documentation"

cd /work
composer create-project -q --no-interaction --no-scripts laravel/laravel app
cd app
local_package
composer require -q --no-interaction --no-scripts barryvdh/laravel-dompdf jukto/dompdf:^0.1
cp -r /work/laravel/app /work/laravel/config /work/laravel/resources /work/laravel/routes /work/laravel/tests .
mkdir -p resources/fonts
cp /work/fonts/*.ttf resources/fonts/
cp .env.example .env
php artisan key:generate -q
php artisan package:discover -q
php artisan vendor:publish -q --provider='Barryvdh\DomPDF\ServiceProvider'
# What the README tells users to change by hand.
sed -i "s|return \[|return [\n    App\\\\Providers\\\\JuktoServiceProvider::class,|" bootstrap/providers.php
sed -i -E "s|'pdf_backend' => .*|'pdf_backend' => \\\\Jukto\\\\Dompdf\\\\JuktoCanvas::class,|" config/dompdf.php
grep -q 'JuktoServiceProvider' bootstrap/providers.php
grep -q 'JuktoCanvas' config/dompdf.php
JUKTO_SHAPER=ffi JUKTO_KEEP_PDF=/work/laravel-ffi.pdf vendor/bin/phpunit --filter InvoiceTest >/work/laravel.log || { cat /work/laravel.log >&2; exit 1; }
JUKTO_SHAPER=http JUKTO_KEEP_PDF=/work/laravel-http.pdf vendor/bin/phpunit --filter InvoiceTest >/work/laravel.log || { cat /work/laravel.log >&2; exit 1; }
for mode in ffi http; do expect "/work/laravel-$mode.pdf" 'চালান INV-7' 'ব্রহ্মপুত্র ট্রেডার্স' '৳ ৩২,৫০০'; done
echo "ok  laravel"
RUN

docker run --rm --network host -u "$(id -u):$(id -g)" -e HOME=/tmp -e COMPOSER_CACHE_DIR=/tmp/composer \
  -e "JUKTO_SERVER=http://127.0.0.1:$port" -e JUKTO_TOKEN \
  -v "$HOME/.cache/jukto-composer:/tmp/composer" -v "$work:/work" -w /work "jukto-php:$version" sh /work/run.sh
cp "$work"/{php,laravel}-{ffi,http}.pdf .example-pdfs/
