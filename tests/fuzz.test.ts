// Random text and damaged fonts. Whatever comes in, Jukto must neither crash
// nor write a broken PDF, and may only throw its own errors.
//
// `pnpm test` runs a short version, `pnpm test:fuzz` the full one: 10,000
// texts per script and 1,000 damaged fonts. FUZZ_RUNS=5 multiplies that,
// FUZZ_SEED repeats an earlier run.
import { createJukto, JuktoError, type LayoutOptions } from '@jukto/core';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { hasTool, validityProblems } from './support/extract.ts';
import { type FontName, fontBytes } from './support/fonts.ts';
import { rawPdf } from './support/raw-pdf.ts';

const factor = Number(process.env.FUZZ_RUNS ?? 0.03);
const seed = Number(process.env.FUZZ_SEED ?? Date.now() % 2 ** 31);
const TEXTS = Math.ceil(10_000 * factor);
const FONTS = Math.ceil(1000 * factor);
const PER_DOCUMENT = 100;
const timeout = 60_000 + 600_000 * factor;

/** fc.double() mostly gives numbers next to zero, so this mixes in evenly spread ones. */
const between = (min: number, max: number) =>
  fc.oneof(
    { arbitrary: fc.nat(1_000_000).map((n) => min + ((max - min) * n) / 1_000_000), weight: 5 },
    { arbitrary: fc.double({ min, max, noNaN: true }), weight: 1 },
  );
const share = fc.nat(999_999).map((n) => n / 1_000_000);
const range = (from: number, to: number) => fc.integer({ min: from, max: to }).map((c) => String.fromCodePoint(c));
const SCRIPTS: Record<string, { font: FontName; letters: fc.Arbitrary<string> }> = {
  Bengali: { font: 'Noto Sans Bengali', letters: range(0x980, 0x9ff) },
  'Bengali (CFF)': { font: 'Noto Sans Bengali OTF', letters: range(0x980, 0x9ff) },
  Devanagari: { font: 'Noto Sans Devanagari', letters: range(0x900, 0x97f) },
  Tamil: { font: 'Noto Sans Tamil', letters: range(0xb80, 0xbff) },
  Arabic: { font: 'Noto Naskh Arabic', letters: range(0x600, 0x6ff) },
  Hebrew: { font: 'Noto Sans Hebrew', letters: range(0x590, 0x5ff) },
  Thai: { font: 'Noto Sans Thai', letters: range(0xe00, 0xe7f) },
  Latin: { font: 'Noto Sans', letters: range(0x20, 0x24f) },
  // Everything there is, including halves of surrogate pairs.
  Any: { font: 'Noto Sans', letters: fc.oneof(range(0, 0x10ffff), range(0xd800, 0xdfff), range(0x2000, 0x206f)) },
};
const FALLBACKS: FontName[] = ['Noto Sans', 'Noto Sans Bengali', 'Noto Naskh Arabic'];

const text = (letters: fc.Arbitrary<string>) =>
  fc
    .array(
      fc.oneof(
        { arbitrary: letters, weight: 12 },
        { arbitrary: fc.constantFrom('\u200c', '\u200d', '\u00ad', '\u2060', '\u0301', '\ufe0f'), weight: 2 },
        { arbitrary: fc.constantFrom(' ', '  ', '\n', '\t', '\r\n', '\u00a0', '\u2028'), weight: 2 },
        { arbitrary: fc.constantFrom('1', '(', ')', '-', '.', 'a', 'অ', 'ب', '😀', '\\', '<'), weight: 1 },
      ),
      { maxLength: 30 },
    )
    .map((parts) => parts.join(''));

const options: fc.Arbitrary<Omit<LayoutOptions, 'font'>> = fc.record(
  {
    size: between(0.5, 200),
    maxWidth: between(0.1, 400),
    align: fc.constantFrom('left', 'center', 'right', 'justify', 'start', 'end'),
    direction: fc.constantFrom('auto', 'ltr', 'rtl'),
    letterSpacing: between(-3, 10),
    wordSpacing: between(-3, 10),
    language: fc.constantFrom('bn', 'hi', 'ar', 'th', 'x-any'),
    features: fc.dictionary(fc.constantFrom('liga', 'kern', 'ss01', 'half', 'init'), fc.boolean()),
    justifyLastLine: fc.boolean(),
  },
  { requiredKeys: ['size'] },
);

/** Runs the check on many random values; on failure fast-check finds the smallest one. */
const property = <T>(arbitrary: fc.Arbitrary<T>, runs: number, check: (value: T) => Promise<void>) =>
  fc.assert(fc.asyncProperty(arbitrary, check), { numRuns: runs, seed, endOnFailure: factor < 1 });

describe.each(Object.entries(SCRIPTS))('random %s text', (_, { font, letters }) => {
  test('always gives a valid PDF that contains all of the text', { timeout }, async () => {
    const jukto = await createJukto({ onWarning: () => {} });
    for (const name of new Set([font, ...FALLBACKS])) jukto.registerFont(name, fontBytes(name));
    const texts = fc.array(fc.tuple(text(letters), options), { minLength: PER_DOCUMENT, maxLength: PER_DOCUMENT });
    await property(texts, Math.ceil(TEXTS / PER_DOCUMENT), async (samples) => {
      const doc = jukto.createDocument();
      const results = samples.map(([value, given]) => {
        const result = doc.drawText(value, 10, 10, {
          ...given,
          font: [font, ...FALLBACKS],
          fontKey: (f) => `F${[font, ...FALLBACKS].indexOf(f.name as FontName)}`,
        });
        expect(result.operators).not.toMatch(/NaN|Infinity|undefined|e[+-]?\d/);
        const kept = result.layout.lines.map((line) => line.text).join('');
        // Control characters are left out; halves of surrogate pairs become U+FFFD.
        const visible = (s: string) => s.toWellFormed().replace(/[\s\p{Cc}]/gu, '');
        expect(visible(kept)).toBe(visible(value));
        for (const line of result.layout.lines) {
          let covered = 0;
          for (const run of [...line.runs].sort((a, b) => a.start - b.start)) {
            expect(run.start).toBe(covered);
            covered = run.end;
          }
          expect(covered).toBe(line.runs.length === 0 ? 0 : line.text.length);
        }
        return result;
      });
      const pdf = await rawPdf(doc, results, [500, 500]);
      if (hasTool('qpdf')) expect(validityProblems(pdf)).toBe('');
    });
    jukto.dispose();
  });
});

describe('damaged fonts', () => {
  const damage = fc.record({
    font: fc.constantFrom<FontName>('Noto Sans Bengali', 'Noto Sans Bengali OTF', 'Noto Naskh Arabic', 'Inter'),
    subset: fc.boolean(),
    // One font in eight is cut short.
    cut: fc.tuple(fc.nat(7), share).map(([n, at]) => (n === 0 ? at : 1)),
    // Some of the damage goes into the header and the table directory.
    edits: fc.array(
      fc.tuple(
        fc.nat(59).map((n) => n === 0),
        share,
        fc.integer({ min: 0, max: 255 }),
      ),
      { minLength: 1, maxLength: 60, size: 'max' },
    ),
  });

  test('are refused with a JuktoError or work', { timeout }, async () => {
    const seen = { worked: 0, refused: 0 };
    await property(damage, FONTS, async ({ font, subset, cut, edits }) => {
      let bytes = fontBytes(font).slice();
      for (const [header, at, value] of edits) bytes[Math.floor(at * (header ? 400 : bytes.length))] = value;
      bytes = bytes.slice(0, Math.ceil(cut * bytes.length));
      const jukto = await createJukto({ onWarning: () => {} });
      try {
        jukto.registerFont('Damaged', bytes);
        const doc = jukto.createDocument({ subset });
        const value = 'ক্ষুদ্র উদ্যোক্তার চালান, AVA 123 سلام';
        const result = doc.drawText(value, 10, 100, { font: 'Damaged', size: 12, maxWidth: 200, fontKey: () => 'F1' });
        expect(result.operators).not.toMatch(/NaN|Infinity|undefined/);
        const pdf = await rawPdf(doc, result, [300, 200]);
        if (hasTool('qpdf')) expect(validityProblems(pdf)).toBe('');
        seen.worked++;
      } catch (error) {
        if (!(error instanceof JuktoError)) throw error;
        seen.refused++;
      } finally {
        jukto.dispose();
      }
    });
    console.log(`damaged fonts: ${seen.worked} worked, ${seen.refused} refused`);
    expect(seen.worked).toBeGreaterThan(0);
    expect(seen.refused).toBeGreaterThan(0);
  });
});
