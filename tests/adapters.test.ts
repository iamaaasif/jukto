import type { Jukto } from '@jukto/core';
import type { PNG } from 'pngjs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADAPTERS } from './support/adapters.ts';
import { type CorpusCase, loadCorpus, loadExpected } from './support/corpus.ts';
import { corpusJukto } from './support/draw.ts';
import { hasTool, mupdfPages, pdfjsPages, popplerPages, validityProblems } from './support/extract.ts';
import { differencesOf, GOLDEN_DPI, hashOf, readGolden, readReviews } from './support/golden.ts';
import { skiaImage } from './support/reference.ts';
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
const drawWith = (name: string): Promise<Uint8Array> => (ADAPTERS[name] as (typeof ADAPTERS)[string])(jukto, cases);
beforeAll(async () => {
  jukto = await corpusJukto();
}, 60_000);
afterAll(() => jukto.dispose());

/** Compares page by page and reports every wrong case at once. */
function expectText(pages: string[], reader?: 'mupdf' | 'pdf.js in dompdf'): void {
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
    // pdf.js ignores the widths of glyphs that only copy as marks, which a CFF
    // font cannot avoid, and so loses its place. dompdf starts a new text object
    // at every font change, and pdf.js takes the correction there for a space.
    if (reader === 'pdf.js in dompdf') loosely ||= c.id === 'bn-otf';
    if (loosely) [want, got] = [charactersOf(want), charactersOf(got)];
    if (want !== got) wrong.push(`${c.id}: ${JSON.stringify(got)} instead of ${JSON.stringify(want)}`);
  });
  expect(wrong).toEqual([]);
}

describe.each(Object.keys(ADAPTERS))('every corpus case drawn through %s', (name) => {
  let pdf: Uint8Array;
  beforeAll(async () => {
    pdf = await drawWith(name);
  }, 60_000);

  test('is a valid PDF', () => {
    expect(validityProblems(pdf)).toBe('');
  });

  test('copies back exactly from poppler', () => expectText(popplerPages(pdf)));
  test('copies back exactly from pdf.js', async () =>
    expectText(await pdfjsPages(pdf), name.startsWith('dompdf') ? 'pdf.js in dompdf' : undefined));
  test.skipIf(!hasTool('mutool'))('copies back exactly from MuPDF', () => expectText(mupdfPages(pdf), 'mupdf'));

  test('looks like the golden images', () => {
    const images = popplerImages(pdf, GOLDEN_DPI);
    expect(images).toHaveLength(cases.length);
    const differences = differencesOf(name);
    const wrong: string[] = [];
    images.forEach((image, i) => {
      const { id } = cases[i] as CorpusCase;
      const golden = readGolden(id);
      const share = golden ? difference(image, golden) : 1;
      if (golden && inkOf(image) > 100 && share < 0.001) return;
      differences.keep(id, image);
      wrong.push(
        golden
          ? `${id}: ${(share * 100).toFixed(2)}% of the ink differs, see .golden-diff`
          : `${id} has no golden image; run pnpm golden:update ${id}`,
      );
    });
    expect(wrong).toEqual([]);
  }, 30_000);
});

test('pdf.js draws the same shapes as poppler', async () => {
  const images = await pdfjsImages(await drawWith('pdf-lib'), GOLDEN_DPI);
  const differences = differencesOf('pdf.js');
  const wrong: { id: string; stray: number }[] = [];
  images.forEach((image, i) => {
    const { id } = cases[i] as CorpusCase;
    const share = stray(image, readGolden(id) as PNG);
    if (share <= 0.01) return;
    differences.keep(id, image);
    wrong.push({ id, stray: share });
  });
  expect(wrong).toEqual([]);
}, 60_000);

// Skia uses optical sizes, ignores the language and drops kerning next to
// spaces, which moves the glyphs of these cases a little. hb-shape.test.ts
// covers them.
const SKIA_DIFFERS = /^(la-inter|ko-cid|ar-mixed|bn-(conjuncts-)?baloo.*)$/;

test('golden images show what Skia, the text engine of Chrome, draws', () => {
  const differences = differencesOf('skia');
  const wrong: { id: string; stray: number }[] = [];
  for (const c of cases) {
    const image = skiaImage(jukto, c, GOLDEN_DPI);
    const share = stray(image, readGolden(c.id) as PNG);
    if (share <= (SKIA_DIFFERS.test(c.id) ? 0.2 : 0.001)) continue;
    differences.keep(c.id, image);
    wrong.push({ id: c.id, stray: share });
  }
  expect(wrong).toEqual([]);
}, 60_000);

test('reviews name a reader and still belong to the image', () => {
  for (const [id, review] of Object.entries(readReviews())) {
    expect(review, id).toMatchObject({ sha256: hashOf(id), reviewer: expect.stringMatching(/\S/) });
  }
});
