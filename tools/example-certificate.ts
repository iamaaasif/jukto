// Fills in the form of examples/jspdf-certificate and keeps the download.
// Started by tools/test-examples.ts, which puts the built page into .example-site.
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm' };
const server = createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname));
  const file = join('.example-site', path === '/' ? 'index.html' : path);
  if (!existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on(
    'response',
    (r) => r.status() >= 400 && !r.url().endsWith('favicon.ico') && problems.push(`${r.status()} ${r.url()}`),
  );
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20_000 }).catch(() => {
      throw new Error(`no download: ${problems.join('; ')}`);
    }),
    page.click('button'),
  ]);
  await download.saveAs('.example-pdfs/certificate.pdf');
} finally {
  await browser.close();
  server.close();
}
