import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fontBytes } from '../../../tests/support/fonts.ts';
import { createJukto, type Jukto, type LayoutOptions } from '../src/index.ts';
import { splitClusters } from '../src/itemize/script.ts';

let jukto: Jukto;
beforeAll(async () => {
  jukto = await createJukto();
  jukto.registerFont('bn', fontBytes('Noto Sans Bengali'));
  jukto.registerFont('ar', fontBytes('Noto Naskh Arabic'));
  jukto.registerFont('th', fontBytes('Noto Sans Thai'));
  jukto.registerFont('la', fontBytes('Noto Sans'), { fallback: true });
});
afterAll(() => jukto.dispose());

const PARAGRAPH = 'ক্ষুদ্র উদ্যোক্তার চালান অনুযায়ী মোট মূল্য পরিশোধ করতে হবে। হোসেন স্বাস্থ্য পরীক্ষা কেন্দ্র থেকে প্রাপ্ত রসিদ সংরক্ষণ করুন।';
const lay = (text: string, extra: Partial<LayoutOptions> = {}) =>
  jukto.layout(text, { font: 'bn', size: 12, ...extra });
const inkWidth = (
  line: { runs: readonly { glyphs: readonly { xAdvance: number }[]; font: { unitsPerEm: number } }[] },
  size = 12,
) => line.runs.reduce((w, r) => w + r.glyphs.reduce((s, g) => s + (g.xAdvance * size) / r.font.unitsPerEm, 0), 0);

describe('line breaking', () => {
  test('wraps to the width without losing text', () => {
    const { lines } = lay(PARAGRAPH, { maxWidth: 150 });
    expect(lines.length).toBeGreaterThan(3);
    for (const line of lines) expect(line.width).toBeLessThanOrEqual(150 + 1e-6);
    expect(lines.map((l) => l.text).join(' ')).toBe(PARAGRAPH);
  });

  test('never breaks inside a syllable, however narrow the box', () => {
    const word = 'ক্ষুদ্রউদ্যোক্তার';
    const { lines } = lay(word, { maxWidth: 1 });
    const starts = new Set(splitClusters(word));
    let at = 0;
    for (const line of lines) {
      expect(starts.has(at)).toBe(true);
      at += line.text.length;
    }
    expect(at).toBe(word.length);
    expect(lines).toHaveLength(starts.size);
  });

  test('breaks a long word at the last syllable that fits', () => {
    const { lines } = lay('স্বাস্থ্যস্বাস্থ্যস্বাস্থ্য', { maxWidth: 60 });
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(line.width).toBeLessThanOrEqual(60 + 1e-6);
  });

  test('keeps hard breaks and empty lines', () => {
    const { lines } = lay('ক\n\nখ\r\nগ', { maxWidth: 100 });
    expect(lines.map((l) => l.text)).toEqual(['ক', '', 'খ', 'গ']);
  });

  test('does not measure or draw spaces at a line end', () => {
    const { lines } = lay('ক   খ', { maxWidth: jukto.measure('ক ', { font: 'bn', size: 12 }).width });
    expect(lines.map((l) => l.text)).toEqual(['ক', 'খ']);
  });

  test('breaks Thai, which has no spaces, between words', () => {
    const { lines } = lay('ภาษาไทยเป็นภาษาที่มีระดับเสียงของคำแน่นอน', { font: 'th', maxWidth: 80 });
    expect(lines.length).toBeGreaterThan(2);
    const words = new Set(
      [...new Intl.Segmenter('th', { granularity: 'word' }).segment('ภาษาไทยเป็นภาษาที่มีระดับเสียงของคำแน่นอน')].map(
        (s) => s.index,
      ),
    );
    let at = 0;
    for (const line of lines) {
      expect(words.has(at)).toBe(true);
      at += line.text.length;
    }
  });

  test('reshapes when a break falls where shaping depends on both sides', () => {
    const text = 'AVAVAVAVAV';
    const { lines } = lay(text, { font: 'la', maxWidth: 20 });
    for (const line of lines) {
      const alone = jukto.shape(line.text, { font: 'la', size: 12 });
      expect(line.width).toBeCloseTo(alone.width, 6);
    }
  });
});

describe('alignment', () => {
  const box = { maxWidth: 200 };
  const x = (align: LayoutOptions['align'], text = 'চালান', extra = {}) =>
    lay(text, { ...box, align, ...extra }).lines[0]?.x;
  const width = () => jukto.measure('চালান', { font: 'bn', size: 12 }).width;

  test('offsets lines inside the box', () => {
    expect(x('left')).toBe(0);
    expect(x('start')).toBe(0);
    expect(x('center')).toBeCloseTo((200 - width()) / 2, 6);
    expect(x('right')).toBeCloseTo(200 - width(), 6);
    expect(x('end')).toBeCloseTo(200 - width(), 6);
  });

  test('start and end follow the paragraph direction', () => {
    const arabic = lay('مرحبا', { ...box, font: 'ar', align: 'start' });
    expect(arabic.lines[0]?.x).toBeCloseTo(200 - (arabic.lines[0]?.width ?? 0), 6);
    expect(lay('مرحبا', { ...box, font: 'ar', align: 'end' }).lines[0]?.x).toBe(0);
  });

  test('without maxWidth, aligns to the widest line', () => {
    const { lines, width: boxWidth } = lay('চালান চালান\nক', { align: 'right' });
    expect(lines[0]?.x).toBeCloseTo(0, 6);
    expect((lines[1]?.x ?? 0) + (lines[1]?.width ?? 0)).toBeCloseTo(boxWidth, 6);
  });

  test('justify can stretch lines that were wrapped before', () => {
    const wrapped = lay(PARAGRAPH, { maxWidth: 150 }).lines.map((l) => l.text);
    const { lines } = lay(wrapped.join('\n'), { maxWidth: 150, align: 'justify', justifyLastLine: true });
    expect(lines.map((l) => l.text)).toEqual(wrapped);
    for (const line of lines) if (line.text.includes(' ')) expect(line.width).toBeCloseTo(150, 6);
  });

  test('justifies every line but the last by widening spaces only', () => {
    const plain = lay(PARAGRAPH, { maxWidth: 150 });
    const { lines } = lay(PARAGRAPH, { maxWidth: 150, align: 'justify' });
    lines.slice(0, -1).forEach((line, i) => {
      if (!line.text.includes(' ')) return;
      expect(line.width).toBeCloseTo(150, 6);
      expect(inkWidth(line)).toBeCloseTo(150, 6);
      const before = plain.lines[i]?.runs.flatMap((r) => r.glyphs) ?? [];
      line.runs
        .flatMap((r) => r.glyphs)
        .forEach((g, k) => {
          if (line.text[g.cluster] !== ' ') expect(g.xAdvance).toBe(before[k]?.xAdvance);
        });
    });
    expect(lines.at(-1)?.width).toBeCloseTo(plain.lines.at(-1)?.width ?? 0, 6);
  });
});

describe('vertical metrics', () => {
  test('stacks lines by lineHeight, first baseline at zero', () => {
    const { lines, height, ascent, descent } = lay('ক\nখ\nগ', { lineHeight: 1.5 });
    expect(lines.map((l) => l.y)).toEqual([0, -18, -36]);
    expect(height).toBeCloseTo(36 + ascent - descent, 6);
  });
  test('defaults to the font line height', () => {
    const m = jukto.measure('ক', { font: 'bn', size: 12 });
    expect(lay('ক\nখ').lines[1]?.y).toBeCloseTo(-m.lineHeight, 6);
  });
});

describe('mixed text', () => {
  test('falls back to registered fallback fonts', () => {
    const line = jukto.shape('চালান Invoice', { font: 'bn', size: 12 });
    expect(line.runs.map((r) => r.font.name)).toEqual(['bn', 'la']);
    expect(line.missing).toEqual([]);
  });
  test('orders right-to-left runs visually on each line', () => {
    const line = jukto.shape('مرحبا abc سلام', { font: 'ar', size: 12 });
    const words = line.runs
      .map((r) => ({ word: line.text.slice(r.start, r.end).trim(), rtl: r.rtl }))
      .filter((r) => r.word);
    expect(words).toEqual([
      { word: 'سلام', rtl: true },
      { word: 'abc', rtl: false },
      { word: 'مرحبا', rtl: true },
    ]);
  });
  test('reorders after wrapping, not before', () => {
    const text = 'واحد اثنان ثلاثة أربعة خمسة';
    const { lines } = lay(text, { font: 'ar', maxWidth: 60 });
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map((l) => l.text).join(' ')).toBe(text);
  });
  test('reports missing characters once', () => {
    expect(lay('☃☃ ক').missing).toEqual([0x2603]);
  });
});

test('letter spacing leaves joined scripts alone and keeps wrapping exact', () => {
  const plain = jukto.measure('مرحبا', { font: 'ar', size: 12 }).width;
  expect(jukto.measure('مرحبا', { font: 'ar', size: 12, letterSpacing: 5 }).width).toBeCloseTo(plain, 6);
  const { lines } = lay(PARAGRAPH, { maxWidth: 150, letterSpacing: 1.5 });
  for (const line of lines) {
    expect(line.width).toBeLessThanOrEqual(150 + 1e-6);
    expect(inkWidth(line)).toBeCloseTo(line.width, 6);
  }
});

test('rejects options that make no sense', () => {
  for (const bad of [{ maxWidth: -1 }, { maxWidth: Number.NaN }, { lineHeight: 0 }, { align: 'middle' as never }]) {
    expect(() => lay('ক', bad)).toThrow(expect.objectContaining({ code: 'BAD_OPTION' }));
  }
});
