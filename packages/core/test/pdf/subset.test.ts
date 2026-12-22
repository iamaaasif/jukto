import { describe, expect, test } from 'vitest';
import { fontBytes } from '../../../../tests/support/fonts.ts';
import { Font } from '../../src/fonts/font.ts';
import { cffCharset } from '../../src/subset/cff.ts';
import { extractFace } from '../../src/subset/sfnt.ts';
import { Subsetter } from '../../src/subset/subsetter.ts';
import { HarfBuzz } from '../../src/wasm/harfbuzz.ts';
import { loadModule } from '../../src/wasm/source.ts';
import { toCollection } from '../sfnt-tools.ts';

const subsetter = async () => await Subsetter.create(await loadModule(undefined, 'subset'));
const open = async (bytes: Uint8Array, index = 0) =>
  new Font(await HarfBuzz.create(await loadModule(undefined, 'shape')), 'f', bytes, index);
const tables = (font: Uint8Array) => {
  const view = new DataView(font.buffer, font.byteOffset);
  return Array.from({ length: view.getUint16(4) }, (_, i) =>
    String.fromCharCode(...font.subarray(12 + i * 16, 16 + i * 16)),
  );
};

describe('Subsetter', () => {
  test('keeps glyph IDs and drops everything PDF does not need', async () => {
    const s = await subsetter();
    const bytes = fontBytes('Noto Sans Bengali');
    const out = s.subset(bytes, 0, [20, 30, 400], false);
    expect(out.length).toBeLessThan(bytes.length / 10);
    expect(tables(out)).toEqual(expect.arrayContaining(['glyf', 'loca', 'head', 'hhea', 'hmtx', 'maxp']));
    for (const gone of ['GSUB', 'GPOS', 'GDEF', 'name']) expect(tables(out)).not.toContain(gone);
  });

  test('gives the same bytes for the same glyphs in any order', async () => {
    const s = await subsetter();
    const bytes = fontBytes('Noto Sans Bengali');
    expect(s.subset(bytes, 0, [20, 30], false)).toEqual(s.subset(bytes, 0, [30, 20, 20], false));
  });

  test('turns a variable font into its default instance', async () => {
    const out = (await subsetter()).subset(fontBytes('Inter'), 0, [10, 11], true);
    expect(tables(out)).not.toContain('fvar');
    expect(tables(out)).not.toContain('gvar');
  });

  test('subsets one face of a collection', async () => {
    const thai = fontBytes('Noto Sans Thai');
    const ttc = toCollection([fontBytes('Noto Sans Hebrew'), thai]);
    const s = await subsetter();
    expect(s.subset(ttc, 1, [5, 6], false)).toEqual(s.subset(thai, 0, [5, 6], false));
  });

  test('reports a font it cannot subset', async () => {
    const s = await subsetter();
    expect(() => s.subset(new Uint8Array(20), 0, [1], false)).toThrow(
      expect.objectContaining({ code: 'SUBSET_FAILED' }),
    );
  });

  test('does not leak: memory stops growing over 1,000 subsets', async () => {
    const s = await subsetter();
    const bytes = fontBytes('Noto Sans Thai');
    for (let i = 0; i < 50; i++) s.subset(bytes, 0, [i, i + 1, i + 2], false);
    const settled = s.memoryBytes;
    for (let i = 0; i < 1000; i++) s.subset(bytes, 0, [i % 100, (i * 7) % 100], false);
    expect(s.memoryBytes).toBe(settled);
  });
});

test('extractFace copies one face out of a collection', async () => {
  const thai = fontBytes('Noto Sans Thai');
  const face = extractFace(toCollection([fontBytes('Noto Sans Hebrew'), thai]), 1);
  const font = await open(face);
  expect(font.postScriptName).toBe('NotoSansThai-Regular');
  expect(tables(face).sort()).toEqual(tables(thai).sort());
  expect(extractFace(thai, 0)).toBe(thai);
});

describe('cffCharset', () => {
  const cff = async (bytes: Uint8Array) => {
    const hb = await HarfBuzz.create(await loadModule(undefined, 'shape'));
    const font = new Font(hb, 'f', bytes, 0);
    return cffCharset(hb.table(font.native, 'CFF '), font.glyphCount);
  };
  test('is undefined for name-keyed fonts, whose CIDs are glyph IDs', async () => {
    expect(await cff(fontBytes('Noto Sans Bengali OTF'))).toBeUndefined();
  });
  test('maps glyph IDs to CIDs in CID-keyed fonts', async () => {
    const charset = await cff(fontBytes('Noto Sans KR'));
    expect(charset?.[0]).toBe(0);
    expect(charset).toHaveLength(104);
    expect(new Set(charset).size).toBe(104);
    expect(Math.max(...(charset ?? []))).toBeGreaterThan(104);
  });
  test('survives damaged data', () => {
    expect(cffCharset(new Uint8Array([1, 0, 4, 1]), 10)).toBeUndefined();
    expect(cffCharset(new Uint8Array(0), 10)).toBeUndefined();
  });
});
