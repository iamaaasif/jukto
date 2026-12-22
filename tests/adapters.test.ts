import type { Jukto } from '@jukto/core';
import type { PNG } from 'pngjs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADAPTERS } from './support/adapters.ts';
import { loadCorpus, loadExpected } from './support/corpus.ts';
import { corpusJukto } from './support/draw.ts';
import { hasTool, mupdfPages, pdfjsPages, popplerPages, validityProblems } from './support/extract.ts';
import { difference, inkOf, pdfjsImages, popplerImages, stray } from './support/render.ts';

const cases = loadCorpus();
const linesOf = (id: string): string =>
  loadExpected(id)
    .lines.map((line) => line.text)
    .join('\n');
const charactersOf = (text: string): string => [...text.replace(/[\s\u200b]/g, '')].sort().join('');
const reversed = (text: string): string =>
  text
    .split('\n')
    .map((line) => [...line].reverse().join(''))
    .join('\n');

let jukto: Jukto;
let reference: PNG[];
beforeAll(async () => {
  jukto = await corpusJukto();
  const pdf = await (ADAPTERS['pdf-lib'] as (typeof ADAPTERS)[string])(jukto, cases);
  reference = popplerImages(pdf, 96);
}, 60_000);
afterAll(() => jukto.dispose());

/** Compares page by page and reports every wrong case at once. */
function expectText(pages: string[], reader?: 'mupdf'): void {
  expect(pages).toHaveLength(cases.length);
  const wrong: string[] = [];
  cases.forEach((c, i) => {
    let want = linesOf(c.id);
    let got = pages[i] as string;
    let loosely = c.extraction === 'characters';
    if (reader === 'mupdf') {
      // MuPDF 1.23 leaves right-to-left lines in visual order, whoever wrote the
      // PDF, and finds spaces by the advances in the font file, which Jukto
      // cannot change in CFF fonts.
      if (c.script === 'Arab' || c.script === 'Hebr') want = reversed(want);
      loosely ||= c.id === 'bn-otf';
    }
    if (loosely) [want, got] = [charactersOf(want), charactersOf(got)];
    if (want !== got) wrong.push(`${c.id}: ${JSON.stringify(got)} instead of ${JSON.stringify(want)}`);
  });
  expect(wrong).toEqual([]);
}

describe.each(Object.keys(ADAPTERS))('every corpus case drawn through %s', (name) => {
  let pdf: Uint8Array;
  beforeAll(async () => {
    pdf = await (ADAPTERS[name] as (typeof ADAPTERS)[string])(jukto, cases);
  }, 60_000);

  test('is a valid PDF', () => {
    expect(validityProblems(pdf)).toBe('');
  });

  test('copies back exactly from poppler', () => expectText(popplerPages(pdf)));
  test('copies back exactly from pdf.js', async () => expectText(await pdfjsPages(pdf)));
  test.skipIf(!hasTool('mutool'))('copies back exactly from MuPDF', () => expectText(mupdfPages(pdf), 'mupdf'));

  test('looks the same as through the other libraries', () => {
    const images = popplerImages(pdf, 96);
    expect(images).toHaveLength(cases.length);
    images.forEach((image, i) => {
      expect(inkOf(image), cases[i]?.id).toBeGreaterThan(100);
      expect(difference(image, reference[i] as PNG), cases[i]?.id).toBeLessThan(0.001);
    });
  }, 30_000);
});

test('poppler and pdf.js draw the same shapes', async () => {
  const pdf = await (ADAPTERS['pdf-lib'] as (typeof ADAPTERS)[string])(jukto, cases);
  const images = await pdfjsImages(pdf, 96);
  const wrong = images
    .map((image, i) => ({ id: cases[i]?.id, stray: stray(image, reference[i] as PNG) }))
    .filter((r) => r.stray > 0.01);
  expect(wrong).toEqual([]);
}, 60_000);
