#!/usr/bin/env bash
# Once, before the first release: publishes 0.0.1 of every package by hand and
# then lets release.yml publish all later versions. npm asks for the second
# factor in the browser. Can be repeated: what is done already is skipped.
#   npm login && bash tools/first-publish.sh
# A new link to a workflow expires unless it publishes within two days, so do
# this when the pull request "Version packages" is ready to be merged.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
version=0.0.1
repository=iamaaasif/jukto
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

who="$(npm whoami 2>/dev/null)" || { echo "Sign in first: npm login" >&2; exit 1; }
# A copy of what is committed, so that nothing else gets into the packages.
git clone -q "$root" "$work/jukto"
cd "$work/jukto"
echo "Publishing $version as $who, from commit $(git rev-parse --short HEAD)"
pnpm install --frozen-lockfile --silent
for file in packages/*/package.json; do
  node -e 'const fs = require("node:fs"); const [, file, version] = process.argv; const p = JSON.parse(fs.readFileSync(file, "utf8")); fs.writeFileSync(file, JSON.stringify({ ...p, version }, null, 2));' "$file" "$version"
done
pnpm --silent build >/dev/null

# The core first: the others need it.
names=()
for directory in packages/core packages/pdf-lib packages/jspdf packages/pdfkit packages/server; do
  name="$(node -p "require('./$directory/package.json').name")"
  names+=("$name")
  if [ "$(npm view "$name@$version" version 2>/dev/null)" = "$version" ]; then
    echo "ok  $name@$version is there already"
    continue
  fi
  (cd "$directory" && pnpm pack --pack-destination "$work/packed" >/dev/null)
  # Provenance can only be proved for packages that a workflow publishes.
  npm publish "$work/packed/$(echo "${name#@}" | tr / -)-$version.tgz" --access public --provenance=false
done
[ "${1:-}" = --only-publish ] && exit

for name in "${names[@]}"; do
  if npm trust list "$name" 2>/dev/null | grep -q "$repository"; then
    echo "ok  $name trusts $repository already"
    continue
  fi
  npm trust github "$name" --repo "$repository" --file release.yml --env release --allow-publish --yes
  # From now on only the workflow, or a person with a second factor.
  npm access set mfa=publish "$name"
done
echo "Done. Merge \"Version packages\" and approve the release within two days."
