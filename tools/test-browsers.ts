// Runs tests/runtime/suite.ts in Chromium, Firefox and WebKit:
//   bash tools/test-browsers.sh            in the container that has all three
//   node tools/test-browsers.ts chromium   with a browser of your own
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, firefox, webkit } from 'playwright';
import type { tests as Tests } from '../tests/runtime/browser.ts';
import { readInput, report } from '../tests/runtime/input.ts';
import type { SuiteResult } from '../tests/runtime/suite.ts';
import { pdfjsText } from '../tests/support/extract.ts';

const path = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));
const dist = (name: string): Buffer => readFileSync(path(`../packages/core/dist/${name}`));
const bundle = await build({
  entryPoints: [path('../tests/runtime/browser.ts')],
  bundle: true,
  write: false,
  outdir: '/',
  splitting: true,
  format: 'esm',
  target: 'es2022',
  logLevel: 'error',
});
const input = readInput();
const files = new Map<string, [type: string, body: Uint8Array | string]>([
  [
    '/',
    [
      'text/html; charset=utf-8',
      `<!doctype html><title>Jukto</title><style>
        @font-face { font-family: "Noto Sans Bengali"; src: url("/font/Noto Sans Bengali") }
        body { font: 16px "Noto Sans Bengali" }
      </style><script type="module" src="/browser.js"></script>`,
    ],
  ],
  ['/input.json', ['application/json', JSON.stringify({ ...input, fonts: input.fonts.map(([name]) => [name]) })]],
  ['/harfbuzz.wasm', ['application/wasm', dist('harfbuzz.wasm')]],
  ['/harfbuzz-subset.wasm', ['application/wasm', dist('harfbuzz-subset.wasm')]],
  ...input.fonts.map(([name, bytes]) => [`/font/${name}`, ['font/ttf', bytes]] as [string, [string, Uint8Array]]),
  ...bundle.outputFiles.map((f) => [f.path, ['text/javascript', f.contents]] as [string, [string, Uint8Array]]),
]);
for (const name of ['inline-shape.js', 'inline-subset.js']) files.set(`/${name}`, ['text/javascript', dist(name)]);

const server = createServer((request, response) => {
  const file = files.get(decodeURIComponent(request.url ?? ''));
  if (!file) return response.writeHead(404).end();
  response.writeHead(200, {
    'Content-Type': file[0],
    // As strict as a page that runs WebAssembly can be; html2canvas needs inline styles.
    'Content-Security-Policy':
      "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; font-src 'self'; " +
      "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src 'self'",
  });
  response.end(file[1]);
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

const TEXT = 'ক্ষুদ্র উদ্যোক্তার চালান, হোসেন স্বাস্থ্য পরীক্ষা। মোট: ৳ ১,২৩৪';
const [, , only = '', referenceFile] = process.argv;
const reference = referenceFile ? (JSON.parse(readFileSync(referenceFile, 'utf8')) as SuiteResult) : undefined;
if (reference) delete reference.files.pdfkit;
let ok = true;
for (const browserType of [chromium, firefox, webkit].filter((type) => !only || only === type.name())) {
  const browser = await browserType.launch();
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`${error}`));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.goto(address);
  await page.waitForFunction('globalThis.tests');
  const call = <K extends keyof typeof Tests>(name: K, ...args: Parameters<(typeof Tests)[K]>) =>
    page.evaluate(
      ([key, values]) =>
        (globalThis as unknown as { tests: Record<string, (...a: unknown[]) => unknown> }).tests[key]?.(...values),
      [name, args] as [string, unknown[]],
    );

  const result = (await call('suite')) as SuiteResult;
  const downloading = page.waitForEvent('download');
  await call('html', `<h1>${TEXT}</h1><p style="width: 300px">${TEXT} ${TEXT}</p>`);
  const pdf = new Uint8Array(readFileSync((await (await downloading).path()) as string));
  const squeeze = (text: string): string => text.replace(/\s+/g, '');
  if (squeeze(await pdfjsText(pdf)) !== squeeze(TEXT + TEXT + TEXT)) result.failures.push('html(): text does not copy');
  // jsPDF alone copies Bangla correctly too, but draws it wrong. This is Jukto's name for the font.
  if (!/\/BaseFont \/[A-Z]{6}\+NotoSansBengali-Regular/.test(Buffer.from(pdf).toString('latin1'))) {
    result.failures.push('html(): not drawn by Jukto');
  }
  if (process.env.JUKTO_KEEP) writeFileSync(`${process.env.JUKTO_KEEP}/${browserType.name()}.pdf`, pdf);
  result.failures.push(...errors);
  result.checks++;
  ok = report(`${browserType.name()} ${browser.version()}`, result, reference) && ok;
  await browser.close();
}
server.close();
process.exitCode = ok ? 0 : 1;
