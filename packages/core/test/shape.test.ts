import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fontBytes } from '../../../tests/support/fonts.ts';
import { createJukto, type Jukto } from '../src/index.ts';

let jukto: Jukto;
beforeAll(async () => {
  jukto = await createJukto({ cacheSize: 4, limits: { maxTextLength: 5000 } });
  jukto.registerFont('bn', fontBytes('Noto Sans Bengali'));
  jukto.registerFont('ar', fontBytes('Noto Naskh Arabic'));
  jukto.registerFont('la', fontBytes('Noto Sans'));
  jukto.registerFont('inter', fontBytes('Inter'));
});
afterAll(() => jukto.dispose());

const glyphs = (text: string, font: string, extra = {}) =>
  jukto.shape(text, { font, size: 10, ...extra }).runs.flatMap((r) => r.glyphs);

describe('shape', () => {
  test('forms conjuncts and reorders vowel signs', () => {
    expect(glyphs('ক্ষ', 'bn')).toHaveLength(1);
    const [first, second] = glyphs('কি', 'bn');
    const ka = glyphs('ক', 'bn')[0]?.gid;
    expect(second?.gid).toBe(ka);
    expect(first?.gid).not.toBe(ka);
  });

  test('splits two-part vowels around the consonant', () => {
    expect(glyphs('মো', 'bn')).toHaveLength(3);
  });

  test('keeps clusters increasing for left-to-right and decreasing for right-to-left runs', () => {
    const ltr = glyphs('হোসেন স্বাস্থ্য', 'bn').map((g) => g.cluster);
    expect(ltr).toEqual([...ltr].sort((a, b) => a - b));
    const rtl = glyphs('مرحبا', 'ar').map((g) => g.cluster);
    expect(rtl).toEqual([...rtl].sort((a, b) => b - a));
  });

  test('reports width in points', () => {
    const at10 = jukto.shape('বাংলা', { font: 'bn', size: 10 }).width;
    expect(jukto.shape('বাংলা', { font: 'bn', size: 20 }).width).toBeCloseTo(at10 * 2, 6);
    expect(at10).toBeGreaterThan(15);
  });

  test('applies OpenType features', () => {
    const plain = jukto.shape('AVAV', { font: 'la', size: 100 }).width;
    const unkerned = jukto.shape('AVAV', { font: 'la', size: 100, features: { kern: false } }).width;
    expect(unkerned).toBeGreaterThan(plain);
    expect(glyphs('12', 'inter', { features: { tnum: 1 } }).map((g) => g.gid)).not.toEqual(
      glyphs('12', 'inter').map((g) => g.gid),
    );
  });

  test('wordSpacing widens spaces only', () => {
    const base = jukto.shape('ক খ গ', { font: 'bn', size: 10 }).width;
    expect(jukto.shape('ক খ গ', { font: 'bn', size: 10, wordSpacing: 3 }).width).toBeCloseTo(base + 6, 6);
    expect(jukto.shape('ক খ গ', { font: 'bn', size: 10, wordSpacing: -1 }).width).toBeCloseTo(base - 2, 6);
    const wide = jukto.layout('ক খ গ', { font: 'bn', size: 10, wordSpacing: 30, maxWidth: base + 6 });
    expect(wide.lines.map((l) => l.text)).toEqual(['ক', 'খ', 'গ']);
    expect(() => jukto.shape('ক', { font: 'bn', size: 10, wordSpacing: Number.NaN })).toThrow(/wordSpacing/);
  });

  test('adds letter spacing between clusters, not after the last', () => {
    const base = jukto.shape('ক্ষুদ্র', { font: 'bn', size: 10 }).width;
    expect(jukto.shape('ক্ষুদ্র', { font: 'bn', size: 10, letterSpacing: 2 }).width).toBeCloseTo(base + 2, 6);
  });

  test('joins Arabic letters', () => {
    const alone = glyphs('ب', 'ar')[0]?.gid;
    const joined = glyphs('بب', 'ar').map((g) => g.gid);
    expect(joined).not.toContain(alone);
  });

  test('treats newlines and tabs in a single line as spaces', () => {
    expect(jukto.shape('ক\nখ\tগ', { font: 'bn', size: 10 }).text).toBe('ক খ গ');
  });

  test('returns an empty line for empty text', () => {
    expect(jukto.shape('', { font: 'bn', size: 10 })).toMatchObject({ width: 0, runs: [], text: '' });
  });

  test('stays correct when the cache evicts and refills', () => {
    const words = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ', 'ছ'];
    const first = words.map((w) => glyphs(w, 'bn')[0]?.gid);
    expect(words.map((w) => glyphs(w, 'bn')[0]?.gid)).toEqual(first);
    expect(new Set(first).size).toBe(words.length);
  });

  test('does not let callers corrupt the cache', () => {
    const before = glyphs('ক', 'bn')[0]?.xAdvance as number;
    (glyphs('ক', 'bn')[0] as { xAdvance: number }).xAdvance = 0;
    expect(glyphs('ক', 'bn')[0]?.xAdvance).toBe(before);
  });

  test('rejects bad input with typed errors', () => {
    expect(() => jukto.shape('ক', { font: 'nope', size: 10 })).toThrow(
      expect.objectContaining({ code: 'FONT_UNKNOWN' }),
    );
    expect(() => jukto.shape('ক', { font: [], size: 10 })).toThrow(expect.objectContaining({ code: 'BAD_OPTION' }));
    for (const size of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => jukto.shape('ক', { font: 'bn', size })).toThrow(expect.objectContaining({ code: 'BAD_OPTION' }));
    }
    expect(() => jukto.shape('ক', { font: 'bn', size: 10, features: { toolong: 1 } })).toThrow(
      expect.objectContaining({ code: 'BAD_OPTION' }),
    );
    expect(() => jukto.shape('ক'.repeat(5001), { font: 'bn', size: 10 })).toThrow(
      expect.objectContaining({ code: 'TEXT_TOO_LONG' }),
    );
  });

  test('replaces lone surrogates instead of failing', () => {
    expect(jukto.shape('a\ud800b', { font: 'la', size: 10 }).text).toBe('a\ufffdb');
  });

  test('measures without drawing', () => {
    const m = jukto.measure('বাংলা', { font: 'bn', size: 10 });
    expect(m.width).toBeCloseTo(jukto.shape('বাংলা', { font: 'bn', size: 10 }).width, 9);
    expect(m.ascent).toBeGreaterThan(0);
    expect(m.descent).toBeLessThan(0);
    expect(m.lineHeight).toBeGreaterThanOrEqual(m.ascent - m.descent - 1e-9);
  });
});
