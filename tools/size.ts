// Sizes of what users download, minified and compressed, against the stored
// ones. Fails when something grew by more than 5 %. Run `pnpm build` first.
//   pnpm size            pnpm size --save
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const LIMIT = 1.05;
const path = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));
const stored = path('./size-baseline.json');

const zipped = (data: Uint8Array): number => gzipSync(data, { level: 9 }).length;
const script = async (name: string): Promise<number> => {
  const { outputFiles } = await build({
    entryPoints: [path(`../packages/${name}/dist/index.js`)],
    bundle: true,
    minify: true,
    write: false,
    format: 'esm',
    external: ['./inline-*', '@jukto/core', 'pdf-lib', '@cantoo/pdf-lib', 'jspdf', 'pdfkit', 'node:*'],
    logLevel: 'error',
  });
  return zipped(outputFiles[0]?.contents ?? new Uint8Array(0));
};
const file = (name: string): number => zipped(readFileSync(path(`../packages/core/dist/${name}`)));

const sizes: Record<string, number> = {
  '@jukto/core': await script('core'),
  'harfbuzz.wasm': file('harfbuzz.wasm'),
  'harfbuzz-subset.wasm': file('harfbuzz-subset.wasm'),
  '@jukto/pdf-lib': await script('pdf-lib'),
  '@jukto/jspdf': await script('jspdf'),
  '@jukto/pdfkit': await script('pdfkit'),
};
if (process.argv.includes('--save')) writeFileSync(stored, `${JSON.stringify(sizes, null, 2)}\n`);
const baseline = JSON.parse(readFileSync(stored, 'utf8')) as Record<string, number>;
for (const [name, size] of Object.entries(sizes)) {
  const limit = (baseline[name] ?? 0) * LIMIT;
  const change = (size / (baseline[name] ?? size) - 1) * 100;
  const grew = size > limit;
  if (grew) process.exitCode = 1;
  console.log(
    `${grew ? 'TOO BIG' : 'ok     '} ${name.padEnd(22)} ${(size / 1024).toFixed(1).padStart(6)} KB gzipped, ${change.toFixed(1)} %`,
  );
}
