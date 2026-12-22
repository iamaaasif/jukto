#!/usr/bin/env bash
# Builds the server image and checks it the way it is meant to run. Run `pnpm build` first.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
image="${1:-jukto-server:local}"
docker build -q -f "$root/packages/server/Dockerfile" -t "$image" "$root" 2>/dev/null

if out="$(docker run --rm "$image" 2>&1)"; then
  echo "the image started without a token" >&2
  exit 1
fi
grep -q "without a token" <<<"$out"

id="$(docker run -d --read-only --cap-drop=ALL --security-opt=no-new-privileges --memory=512m \
  -e JUKTO_TOKEN=secret -p 127.0.0.1::8787 "$image")"
trap 'docker rm -f "$id" >/dev/null' EXIT
uid="$(docker exec "$id" id -u)"
[ "$uid" -gt 0 ]
docker exec "$id" grep -q HarfBuzz THIRD_PARTY_NOTICES.md
docker exec "$id" test -s LICENSE
url="http://$(docker port "$id" 8787/tcp | head -1)"
for _ in $(seq 50); do curl -fs "$url/healthz" >/dev/null 2>&1 && break; sleep 0.1; done
curl -fsS "$url/healthz" | grep -q '"ok"'
[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$url/v1/shape")" = 401 ]
font="$(curl -fsS -H 'Authorization: Bearer secret' -H 'Content-Type: font/ttf' \
  --data-binary @"$root/fonts/NotoSansBengali-Regular.ttf" "$url/v1/fonts" | grep -oE '[0-9a-f]{64}')"
curl -fsS -H 'Authorization: Bearer secret' -H 'Content-Type: application/json' \
  -d "{\"texts\":[{\"text\":\"ক্ষ\",\"fonts\":[\"$font\"]}]}" "$url/v1/shape" | grep -q '"script":"Beng"'
docker stop -t 8 "$id" >/dev/null
[ "$(docker inspect -f '{{.State.ExitCode}}' "$id")" = 0 ]
echo "the image works"
