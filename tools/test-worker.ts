// Runs tests/runtime/suite.ts in workerd, the runtime of Cloudflare Workers:
//   node tools/test-worker.ts [reference.json]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { readInput, report } from '../tests/runtime/input.ts';
import type { SuiteResult } from '../tests/runtime/suite.ts';

const path = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));
const bundle = await build({
  entryPoints: [path('../tests/runtime/worker.ts')],
  bundle: true,
  write: false,
  format: 'esm',
  target: 'es2024',
  conditions: ['workerd', 'worker', 'browser'],
  external: ['./*.wasm', 'html2canvas', 'dompurify', 'canvg'],
  logLevel: 'error',
});
const wasm = (name: string) => ({
  type: 'wasm' as const,
  contents: new Uint8Array(readFileSync(path(`../packages/core/dist/${name}`))),
});
const miniflare = new Miniflare({
  workers: [
    {
      config: {
        name: 'suite',
        compatibilityDate: '2026-12-01',
        manifest: {
          mainModule: 'worker.js',
          modules: {
            'worker.js': { type: 'esm', contents: bundle.outputFiles[0]?.text ?? '' },
            'harfbuzz.wasm': wasm('harfbuzz.wasm'),
            'harfbuzz-subset.wasm': wasm('harfbuzz-subset.wasm'),
          },
        },
      },
    },
  ],
});
try {
  const input = readInput();
  const form = new FormData();
  form.set('input', JSON.stringify({ ...input, fonts: input.fonts.map(([name]) => [name]) }));
  for (const [name, bytes] of input.fonts) form.set(name, new Blob([bytes as BlobPart]));
  // Encoded here: miniflare takes its own FormData only.
  const encoded = new Response(form);
  const response = await miniflare.dispatchFetch('http://worker/', {
    method: 'POST',
    headers: { 'Content-Type': encoded.headers.get('content-type') as string },
    body: await encoded.arrayBuffer(),
  });
  if (!response.ok) throw new Error(await response.text());
  const [, , reference] = process.argv;
  const wanted = reference ? (JSON.parse(readFileSync(reference, 'utf8')) as SuiteResult) : undefined;
  if (wanted) delete wanted.files.pdfkit;
  if (!report('workerd', (await response.json()) as SuiteResult, wanted)) process.exitCode = 1;
} finally {
  await miniflare.dispose();
}
