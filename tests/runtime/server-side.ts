// The suite in Node, Bun or Deno, with the packages as they are published:
//   node|bun|deno run -A tests/runtime/server-side.ts [reference.json]

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/pdfkit';
import PDFDocument from 'pdfkit';
import { fontBytes, fontPath } from '../support/fonts.ts';
import { readInput, report } from './input.ts';
import { runSuite } from './suite.ts';

const g = globalThis as { Bun?: { version: string }; Deno?: { version: { deno: string } } };
const name = g.Bun ? `Bun ${g.Bun.version}` : g.Deno ? `Deno ${g.Deno.version.deno}` : `Node ${process.versions.node}`;
const result = await runSuite(readInput(), [{ wasm: 'inline', subsetWasm: 'inline' }, {}]);

// PDFKit needs Node's streams, so only these runtimes can run it.
const jukto = await createJukto();
jukto.registerFont('Bangla', fontBytes('Noto Serif Bengali'));
await applyJukto(PDFDocument, jukto);
const doc = new PDFDocument({ compress: false, info: { CreationDate: new Date(0) } });
const hash = createHash('sha256');
doc.on('data', (chunk) => hash.update(chunk));
const done = new Promise((resolve) => doc.on('end', resolve));
doc.font(fontPath('Noto Sans Bengali'), 20).text('ক্ষুদ্র উদ্যোক্তার চালান', { underline: true });
doc.font('Bangla').juktoText('হোসেন স্বাস্থ্য পরীক্ষা', { width: 200, align: 'right' }).end();
await done;
result.files.pdfkit = hash.digest('hex');

const [, , reference, write] = process.argv;
if (write && reference) writeFileSync(reference, JSON.stringify(result));
const ok = report(name, result, reference && !write ? JSON.parse(readFileSync(reference, 'utf8')) : undefined);
process.exit(ok ? 0 : 1);
