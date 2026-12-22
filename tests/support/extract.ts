import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { constants, inflateSync } from 'node:zlib';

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

/** The CI image has every tool. Elsewhere, checks that need a missing one pass without running. */
const COMPLETE = process.env.JUKTO_ALL_TOOLS === '1';
const found = new Map<string, boolean>();
export function hasTool(name: string): boolean {
  let there = found.get(name);
  if (there === undefined) {
    there = spawnSync('sh', ['-c', `command -v ${name}`]).status === 0;
    if (!there && COMPLETE) throw new Error(`${name} is missing from the CI image`);
    found.set(name, there);
  }
  return there;
}

/** Complaints of `qpdf --check` and `mutool clean`; empty for a sound file. */
export const validityProblems = (pdf: Uint8Array): string =>
  withFile(pdf, (path) => {
    let problems = '';
    if (hasTool('qpdf')) {
      const run = spawnSync('qpdf', ['--check', path], { encoding: 'utf8' });
      if (run.status !== 0 || /warning|error/i.test(run.stderr)) problems += run.stdout + run.stderr;
    }
    if (hasTool('mutool')) {
      const run = spawnSync('mutool', ['clean', path, `${path}.out`], { encoding: 'utf8' });
      if (run.status !== 0 || run.stderr) problems += run.stderr || `mutool clean: exit ${run.status}`;
    }
    return problems;
  });

/** A PDF as text, followed by all its streams decompressed. */
export function unpack(pdf: Uint8Array): string {
  const file = Buffer.from(pdf);
  let out = file.toString('latin1');
  for (const match of out.matchAll(/stream\r?\n/g)) {
    try {
      out += `\n${inflateSync(file.subarray(match.index + match[0].length), { finishFlush: constants.Z_SYNC_FLUSH }).toString('latin1')}`;
    } catch {
      // Not compressed.
    }
  }
  return out;
}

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
