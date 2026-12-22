#!/usr/bin/env bash
# Installs the packed packages into an empty project and uses them there, as
# ES modules, as CommonJS and from TypeScript. Run `pnpm build` first.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$root"
overrides=""
for dir in packages/*/; do
  name="$(node -p "require('./$dir/package.json').name")"
  (cd "$dir" && pnpm pack --pack-destination "$work" >/dev/null)
  file="$(ls -t "$work"/*.tgz | head -1)"
  npx --no-install publint "$file" --strict
  overrides="$overrides\"$name\": \"file:$file\","
done
cp tests/consumer/* "$work"
cat > "$work/package.json" <<JSON
{ "name": "consumer", "private": true, "dependencies": { ${overrides%,} , "pdf-lib": "1.17.1", "jspdf": "4.2.1", "pdfkit": "0.21.0" } }
JSON
cd "$work"
npm install --no-audit --no-fund --loglevel=error --prefer-offline
ln -s "$root/fonts" fonts
mkdir -p node_modules/@types
cp -rL "$root/node_modules/@types/pdfkit" node_modules/@types/
node esm.mjs
node cjs.cjs
for file in types.mts types.cts; do
  node "$root/node_modules/typescript/bin/tsc" --noEmit --strict --module nodenext --target es2022 \
    --lib es2024,dom --types node --typeRoots "$root/node_modules/@types" "$file"
done
echo "packages install and run"
