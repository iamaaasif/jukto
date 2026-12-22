// Every code block of the documentation runs, or is checked in another way.
import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createJuktoServer } from '@jukto/server';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { root, snippets } from '../tools/docs-snippets.ts';

const run = promisify(execFile);
const all = snippets();
const of = (...languages: string[]) => all.filter((s) => languages.includes(s.language));

const READ = `import { readFile, writeFile } from 'node:fs/promises';`;
// The pages are written for browsers here: paths of fonts start at the site.
const FETCH = `
const { readFile: readForFetch } = await import('node:fs/promises');
const network = globalThis.fetch;
globalThis.location = new URL('http://site.test/');
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith('/') && !String(url).startsWith(location.href)) return network(url, options);
  const name = String(url).split('/').at(-1);
  return new Response(await readForFetch(name), {
    headers: { 'Content-Type': name.endsWith('.wasm') ? 'application/wasm' : 'font/ttf' },
  });
};`;
const JUKTO = `
import { createJukto } from '@jukto/core';
const jukto = await createJukto();
jukto.registerFont('Bangla', await (await import('node:fs/promises')).readFile('NotoSansBengali-Regular.ttf'));`;

/** What comes before a block that is not complete, as its page explains it. */
const CONTEXTS: Record<string, string> = {
  'pdf-lib': `${READ}${JUKTO}
import { attach } from '@jukto/pdf-lib';
import { PDFDocument } from 'pdf-lib';
const pdf = await PDFDocument.create();
const page = pdf.addPage();
const text = attach(pdf, jukto);`,
  jspdf: `${FETCH}${JUKTO}
import { applyJukto } from '@jukto/jspdf';
import { jsPDF } from 'jspdf';
await applyJukto(jsPDF, jukto);
const doc = new jsPDF();
doc.addJuktoFont('Bangla').setFont('Bangla');`,
  pdfkit: `${READ}${JUKTO}
jukto.removeFont('Bangla');
import { applyJukto } from '@jukto/pdfkit';
import PDFDocument from 'pdfkit';
await applyJukto(PDFDocument, jukto);
const doc = new PDFDocument();`,
  core: `${READ}${JUKTO}`,
  browser: `${FETCH}
import { createJukto } from '@jukto/core';`,
  fontkit: `${READ}
import 'regenerator-runtime/runtime.js';
import { PDFDocument } from 'pdf-lib';
const pdf = await PDFDocument.create();
const page = pdf.addPage();
const fontBytes = await readFile('NotoSansBengali-Regular.ttf');`,
  addfont: `${READ}${FETCH}
import { jsPDF } from 'jspdf';
const base64Font = (await readFile('NotoSansBengali-Regular.ttf')).toString('base64');`,
  server: READ,
  config: '',
  'readme-pdf-lib': `${READ}
import { createJukto } from '@jukto/core';
import { attach } from '@jukto/pdf-lib';
import { PDFDocument } from 'pdf-lib';
const pdf = await PDFDocument.create();
const page = pdf.addPage();`,
  'readme-jspdf': `${READ}
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/jspdf';
import { jsPDF } from 'jspdf';
const fontBytes = await readFile('NotoSansBengali-Regular.ttf');`,
  'readme-pdfkit': `
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/pdfkit';
import PDFDocument from 'pdfkit';`,
};

/** Blocks that cannot run here, and what covers them instead. */
const ELSEWHERE: Record<string, string> = {
  worker: 'tests/runtime/worker.ts and examples/cloudflare-worker run in workerd',
  deno: 'tools/test-runtimes.sh runs the packages in Deno',
  'no-ttc': 'packages/core/test opens collections; there is no free one to ship',
};

let work: string;
beforeAll(() => {
  // Inside the repository, so that the blocks find its packages.
  mkdirSync(join(root, 'docs/.vitepress/cache'), { recursive: true });
  work = mkdtempSync(join(root, 'docs/.vitepress/cache/snippets-'));
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

test('finds the blocks', () => {
  expect(all.length).toBeGreaterThan(60);
  // One of these has no test yet when this fails.
  const known = ['js', 'sh', 'php', 'ini', 'css'];
  expect(all.filter((s) => !known.includes(s.language)).map((s) => `${s.file}:${s.line} ${s.language}`)).toEqual([]);
});

describe('JavaScript', () => {
  for (const [i, { file, line, code, context }] of of('js').entries()) {
    if (context && ELSEWHERE[context]) continue;
    test.concurrent(`${file}:${line}`, { timeout: 60_000 }, async () => {
      if (context !== undefined) expect(Object.keys(CONTEXTS)).toContain(context);
      const cwd = join(work, String(i));
      mkdirSync(cwd);
      for (const name of readdirSync(join(root, 'fonts'))) {
        if (/^Noto.*-Regular\.ttf$/.test(name)) cpSync(join(root, 'fonts', name), join(cwd, name));
      }
      for (const name of ['harfbuzz.wasm', 'harfbuzz-subset.wasm']) {
        cpSync(join(root, 'packages/core/src/wasm', name), join(cwd, name));
      }
      let source = code;
      let close = async (): Promise<void> => {};
      if (context === 'server') {
        const server = await createJuktoServer({ port: 0 });
        const { port } = await server.listen();
        source = code.replace('127.0.0.1:8787', `127.0.0.1:${port}`);
        close = () => server.close();
      }
      // A page that loads its fonts from the site is written for browsers.
      const before = context === undefined ? (code.includes("fetch('/") ? FETCH : '') : CONTEXTS[context];
      writeFileSync(join(cwd, 'snippet.mjs'), `${before}\n${source}`);
      try {
        const alias = join(root, 'tools/alias.mjs');
        const { stderr } = await run(process.execPath, ['--import', alias, 'snippet.mjs'], { cwd });
        // Warnings about fonts would mean that a reader gets a poor result.
        expect(stderr.replace(/^.*(ExperimentalWarning|--trace-warnings).*$/gm, '').trim()).toBe('');
      } finally {
        await close();
      }
      for (const name of readdirSync(cwd).filter((n) => n.endsWith('.pdf'))) {
        const pdf = readFileSync(join(cwd, name));
        expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
        expect(pdf.length).toBeGreaterThan(2000);
      }
    });
  }
});

test('commands use scripts and packages that exist', () => {
  const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { scripts: object };
  const packages = ['core', 'pdf-lib', 'jspdf', 'pdfkit', 'server'].map((name) => `@jukto/${name}`);
  const known = new Set([...packages, 'pdf-lib', 'jspdf', 'pdfkit']);
  // Commands of the examples and of the system; tools/test-examples.ts and test-php-examples.sh run most of them.
  const others =
    /^(npm (start|run (dev|build))|npm install$|apt install|curl |docker (build|run) |composer (install|require jukto\/dompdf)|php invoice\.php|bash tools\/)/;
  for (const { file, line, code } of of('sh')) {
    for (const full of code.split('\n').filter((l) => l.trim() && !l.startsWith('#'))) {
      const command = full
        .replace(/\s+#.*$/, '')
        .replace(/^(\w+=("[^"]*"|\S*)\s+)+/, '')
        .trim();
      const where = `${file}:${line}: ${command}`;
      const [program, verb = '', ...rest] = command.split(/\s+/);
      if (program === 'pnpm') expect([...Object.keys(scripts), 'install'], where).toContain(verb);
      else if (program === 'npx') expect(known, where).toContain(verb);
      else if (program === 'npm' && verb === 'install' && rest.length > 0) {
        for (const name of rest) expect(known, where).toContain(name);
      } else expect(command, where).toMatch(others);
    }
  }
});

test('PHP blocks are run by tools/test-php-examples.sh', () => {
  const script = readFileSync(join(root, 'tools/test-php-examples.sh'), 'utf8');
  expect(script).toContain('docs-snippets.ts');
  // PHP prints code without this as text, and calls that a success.
  for (const { file, line, code, context } of of('php')) {
    if (context === undefined || context === 'woocommerce')
      expect(code.startsWith('<?php'), `${file}:${line}`).toBe(true);
  }
  const contexts = new Set(
    of('php')
      .map((s) => s.context)
      .filter((c) => c !== undefined),
  );
  for (const context of contexts) expect(script).toContain(`.${context}.php`);
});
