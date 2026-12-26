// Opens the built documentation in Chromium, Firefox and WebKit and uses the
// playground, also without a network:
//   JUKTO_BROWSER_SCRIPT=tools/test-docs.ts bash tools/test-browsers.sh
// Run `pnpm build && pnpm docs:build` first.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { type BrowserType, chromium, firefox, type Page, webkit } from 'playwright';

const SITE = 'docs/.vitepress/dist';
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
};
// Finds files the way GitHub Pages does.
const server = createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname));
  const file = [path, `${path}.html`, join(path, 'index.html')]
    .map((name) => join(SITE, name))
    .find((name) => existsSync(name) && statSync(name).isFile());
  if (!file) return response.writeHead(404).end();
  response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
  response.end(readFileSync(file));
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const pages = readdirSync(SITE, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.html') && name !== '404.html')
  .map((name) => `/${name.replace(/(index)?\.html$/, '')}`);

// A shared link shows a title and a picture that is part of the site.
for (const path of pages) {
  const html = readFileSync(join(SITE, path.endsWith('/') ? `${path}index.html` : `${path}.html`), 'utf8');
  const tag = (name: string): string =>
    new RegExp(`<meta property="${name}" content="([^"]*)"`).exec(html)?.[1] ?? assert.fail(`${path} has no ${name}`);
  assert.notEqual(tag('og:title'), '', `${path} has an empty og:title`);
  const picture = readFileSync(join(SITE, tag('og:image').replace('https://iamaaasif.github.io/jukto/', '')));
  // The size stands at the start of a PNG file.
  assert.equal(tag('og:image:width'), String(picture.readUInt32BE(16)));
  assert.equal(tag('og:image:height'), String(picture.readUInt32BE(20)));
}

/** The two sides once they show the given text. */
async function verdicts(page: Page): Promise<{ alone: string; joined: string }> {
  const read = async (side: string): Promise<string> => page.locator(`section.${side}`).innerText();
  return { alone: await read('alone'), joined: await read('joined') };
}

/** Changes something, waits until the drawing on the right side is new. */
async function redraw(page: Page, change: () => Promise<unknown>): Promise<void> {
  const picture = (): Promise<string> =>
    page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('section.joined canvas');
      return canvas?.width ? canvas.toDataURL() : '';
    });
  const before = await picture();
  await change();
  let last = before;
  // Settled: a change of the window's width, for example, draws once more.
  for (let i = 0, same = 0; i < 200; i++) {
    const now = await picture();
    same = now === last ? same + 1 : 0;
    last = now;
    if (now !== '' && now !== before && same >= 6) return;
    await page.waitForTimeout(100);
  }
  throw new Error(`nothing new was drawn: ${await page.locator('.playground').innerText()}`);
}

async function check(type: BrowserType): Promise<void> {
  const browser = await type.launch();
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    const problems: string[] = [];
    let offline = false;
    page.on('pageerror', (error) => problems.push(`${page.url()}: ${error.message}`));
    let otf = false;
    page.on('console', (m) => {
      if (offline || m.type() !== 'error') return;
      // jsPDF alone cannot embed .otf fonts, says so here and leaves the text out.
      if (otf && m.text().startsWith('jsPDF PubSub Error')) return;
      problems.push(`${page.url()}: ${m.text()}`);
    });
    page.on('request', (r) => {
      if (!/^(data|blob):/.test(r.url()) && !r.url().startsWith(origin)) problems.push(`request to ${r.url()}`);
    });
    page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));

    for (const path of pages) {
      await page.goto(origin + path, { waitUntil: 'load' });
      const overflow = await page.evaluate(() => {
        // Safari before version 16 does not know `overflow: clip`.
        for (const element of document.querySelectorAll<HTMLElement>('*'))
          if (getComputedStyle(element).overflowX === 'clip') element.style.overflowX = 'visible';
        return document.documentElement.scrollWidth - window.innerWidth;
      });
      assert.ok(overflow <= 0, `${path} is wider than the window`);
    }

    await redraw(page, () => page.goto(`${origin}/playground`));
    const right = 'the text is what you typed';
    let sides = await verdicts(page);
    assert.match(sides.joined, new RegExp(right));

    for (const script of ['Hindi', 'Tamil', 'Arabic', 'Hebrew', 'Thai', 'Bangla']) {
      await redraw(page, () => page.getByRole('button', { name: script }).click());
      sides = await verdicts(page);
      assert.match(sides.joined, new RegExp(right), `${script}: ${sides.joined}`);
    }

    // A font of one's own, and a file that is none.
    otf = true;
    const file = page.locator('input[type=file]');
    await redraw(page, () => file.setInputFiles('fonts/NotoSansBengali-Regular.otf'));
    assert.equal(await page.getByLabel('Font', { exact: true }).inputValue(), 'NotoSansBengali-Regular');
    assert.match((await verdicts(page)).joined, new RegExp(right));
    await file.setInputFiles('package.json');
    await page.getByText('it is not a TrueType or OpenType file').waitFor();
    await redraw(page, () => page.getByLabel('Font', { exact: true }).selectOption('Noto Sans Bengali'));

    otf = false;
    sides = await verdicts(page);
    assert.match(sides.joined, new RegExp(right));

    // Without a network from here on.
    await page.waitForLoadState('networkidle');
    offline = true;
    await context.setOffline(true);
    const secret = 'গোপন রশ্মি ক্ষণিকের';
    await redraw(page, () => page.locator('textarea').fill(secret));
    await page.getByLabel('pdf-lib').check();
    await page.getByRole('heading', { name: 'pdf-lib with Jukto' }).waitFor();
    await page.waitForTimeout(500);
    sides = await verdicts(page);
    assert.match(sides.joined, new RegExp(right));
    assert.match(sides.alone, /the text is different/);

    const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('Download this PDF').click()]);
    const pdf = readFileSync(await download.path());
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    // One font with a few glyphs, not a whole one.
    assert.ok(pdf.length > 2000 && pdf.length < 20_000, `the PDF has ${pdf.length} bytes`);

    const kept = await page.evaluate(async () => {
      const databases = 'databases' in indexedDB ? await indexedDB.databases() : [];
      const caches_ = 'caches' in window ? await caches.keys() : [];
      return JSON.stringify([
        { ...localStorage },
        { ...sessionStorage },
        document.cookie,
        databases,
        caches_,
        location.href,
      ]);
    });
    assert.ok(!kept.includes('গোপন') && !kept.includes(encodeURIComponent('গোপন')), `the text was stored: ${kept}`);

    // Empty text asks for some, and an empty network is reported and can be tried again.
    await page.locator('textarea').fill(' ');
    await page.getByText('Type some text').waitFor();
    await page.locator('textarea').fill(secret);
    await page.getByLabel('Font', { exact: true }).selectOption('Tiro Bangla');
    // Fonts chosen before may still be in the browser's cache, so accept both.
    await page.waitForTimeout(1500);
    offline = false;
    await context.setOffline(false);
    const again = page.getByRole('button', { name: 'Try again' });
    if (await again.isVisible()) await redraw(page, () => again.click());

    assert.deepEqual(problems, []);
    console.log(`ok  ${type.name()} ${browser.version()}: ${pages.length} pages and the playground`);
  } finally {
    await browser.close();
  }
}

const chosen = process.argv[2];
let failed = false;
for (const type of [chromium, firefox, webkit]) {
  if (chosen && type.name() !== chosen) continue;
  await check(type).catch((error) => {
    failed = true;
    console.error(`FAILED  ${type.name()}: ${error instanceof Error ? error.message : error}`);
  });
}
server.close();
process.exitCode = failed ? 1 : 0;
