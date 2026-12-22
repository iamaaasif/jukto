import { describe, expect, test } from 'vitest';
import { glyphTexts } from '../../src/pdf/text-map.ts';

const map = (text: string, clusters: number[], rtl = false) =>
  glyphTexts(
    clusters.map((cluster) => ({ cluster })),
    text,
    0,
    text.length,
    rtl,
  );

describe('glyphTexts', () => {
  test('gives a ligature all of its characters', () => {
    expect(map('ক্ষ', [0])).toEqual(['ক্ষ']);
  });
  test('shares the characters of a cluster between its glyphs in reading order', () => {
    expect(map('কি', [0, 0])).toEqual(['ক', 'ি']);
    expect(map('ক্ষি', [0, 0])).toEqual(['ক্ষ', 'ি']);
  });
  test('leaves the surplus glyph of a split vowel without text', () => {
    expect(map('মো', [0, 0, 0])).toEqual(['ম', 'ো', '']);
  });
  test('keeps joiners attached to a visible character', () => {
    expect(map('র\u200d্যা', [0, 0])).toEqual(['র\u200d্য', 'া']);
    expect(map('\u200dক', [1])).toEqual(['\u200dক']);
    expect(map('ক\u200c', [0])).toEqual(['ক\u200c']);
  });
  test('keeps text that is nothing but joiners', () => {
    expect(map('\u200d\u200c', [0])).toEqual(['\u200d\u200c']);
  });
  test('never splits a surrogate pair', () => {
    expect(map('😀', [0, 0])).toEqual(['😀', '']);
  });
  test('assigns right-to-left clusters from the right', () => {
    // Visual order: mark, base. Logical order: base, mark.
    expect(map('لا', [0, 0], true)).toEqual(['ا', 'ل']);
    expect(map('سلام', [3, 1, 0], true)).toEqual(['م', 'لا', 'س']);
  });
  test('covers text whose first characters left no glyph', () => {
    expect(glyphTexts([{ cluster: 3 }], 'ab\u200dc', 2, 4, false)).toEqual(['\u200dc']);
  });
  test('joined in reading order it always gives the text back', () => {
    const text = 'হোসেন';
    expect(map(text, [0, 0, 0, 2, 2, 4]).join('')).toBe(text);
  });
});
