import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function withFile<T>(pdf: Uint8Array, use: (path: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'jukto-'));
  try {
    const path = join(dir, 'in.pdf');
    writeFileSync(path, pdf);
    return use(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Tools the gates need; tests that use a missing one are skipped outside the CI image. */
export const hasTool = (name: string): boolean => spawnSync('sh', ['-c', `command -v ${name}`]).status === 0;

/** Line ends vary between tools and carry no meaning here; direction marks are layout hints. */
const tidy = (text: string): string =>
  text
    .replace(/[\f\u200e\u200f\u202a-\u202e]/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');

/** `pdftotext` in reading order, the way viewers built on poppler copy text. */
export const popplerText = (pdf: Uint8Array): string =>
  withFile(pdf, (path) => tidy(execFileSync('pdftotext', ['-enc', 'UTF-8', path, '-'], { encoding: 'utf8' })));

export const mupdfText = (pdf: Uint8Array): string =>
  withFile(pdf, (path) =>
    tidy(
      execFileSync('mutool', ['draw', '-q', '-F', 'txt', path], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
    ),
  );

/** Text the way a pdf.js viewer copies it. */
export async function pdfjsText(pdf: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: pdf.slice(), verbosity: 0 });
  const doc = await task.promise;
  let out = '';
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    for (const item of content.items) if ('str' in item) out += item.str + (item.hasEOL ? '\n' : '');
    out += '\n';
  }
  await task.destroy();
  return tidy(out);
}
