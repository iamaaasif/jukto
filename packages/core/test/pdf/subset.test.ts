import { describe, expect, test, vi } from 'vitest';
import { fontBytes } from '../../../../tests/support/fonts.ts';
import { Font } from '../../src/fonts/font.ts';
import { cffCharset } from '../../src/subset/cff.ts';
import { extractFace, tableOf, tableTags } from '../../src/subset/sfnt.ts';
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

  test.each([
    ['no memory for the font', { malloc: () => 0 }, 'ENGINE'],
    ['no memory for the plan', { hb_subset_input_create_or_fail: () => 0 }, 'ENGINE'],
    ['a font without outlines', { hb_blob_get_length: () => 0 }, 'SUBSET_FAILED'],
  ])('reports %s', async (_, broken, code) => {
    const { exports } = await WebAssembly.instantiate(await loadModule(undefined, 'subset'), {});
    const instantiate = vi.spyOn(WebAssembly, 'instantiate');
    // Which overload is mocked depends on the last one TypeScript sees.
    instantiate.mockResolvedValue({ exports: { ...exports, ...broken } } as never);
    try {
      const s = await subsetter();
      expect(() => s.subset(fontBytes('Noto Sans Thai'), 0, [1], false)).toThrow(expect.objectContaining({ code }));
    } finally {
      instantiate.mockRestore();
    }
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

test('tables are found by name; damaged files have none', () => {
  const thai = fontBytes('Noto Sans Thai');
  expect(tableTags(thai)).toContain('glyf');
  expect(tableTags(new Uint8Array(5)).size).toBe(0);
  expect(tableOf(thai, 'head')).toHaveLength(54);
  expect(tableOf(thai, 'CFF ')).toBeUndefined();
});

/** A CFF table with the given top dictionary; the charset goes where `charset` says. */
function smallCff(top: number[], rest: number[] = [], names = [0, 1, 1, 1, 2, 65]): Uint8Array {
  const dictionary = top.length === 0 ? [0, 0] : [0, 1, 1, 1, 1 + top.length, ...top];
  return new Uint8Array([1, 0, 4, 1, ...names, ...dictionary, ...rest]);
}

describe('cffCharset', () => {
  const ROS = [140, 140, 139, 12, 30];
  // `29` starts a four-byte number; the charset follows the dictionary.
  const top = [...ROS, 29, 0, 0, 0, 26, 15];
  const names = [0, 1, 1, 1, 2, 65];
  const at = 4 + names.length + 5 + top.length;
  const withCharset = (...charset: number[]) => smallCff([...ROS, 29, 0, 0, 0, at, 15], charset);

  test('reads all three charset formats', () => {
    expect([...(cffCharset(withCharset(0, 0, 7, 1, 0), 3) ?? [])]).toEqual([0, 7, 256]);
    expect([...(cffCharset(withCharset(1, 0, 7, 2, 0, 90, 0), 5) ?? [])]).toEqual([0, 7, 8, 9, 90]);
    expect([...(cffCharset(withCharset(2, 0, 7, 0, 200), 4) ?? [])]).toEqual([0, 7, 8, 9]);
  });
  test('takes glyph IDs for CIDs when there is no charset of its own', () => {
    expect([...(cffCharset(smallCff(ROS), 3) ?? [])]).toEqual([0, 1, 2]);
    expect([...(cffCharset(smallCff([...ROS, 140, 15]), 3) ?? [])]).toEqual([0, 1, 2]);
  });
  test('skips operands it does not need: real numbers, large, negative and reserved ones', () => {
    const others = [30, 0x12, 0xaf, 5, 28, 255, 254, 6, 247, 10, 7, 251, 10, 8, 255, 9];
    expect([...(cffCharset(smallCff([...others, ...ROS]), 2) ?? [])]).toEqual([0, 1]);
  });
  test('gives up on tables that make no sense', () => {
    expect(cffCharset(smallCff([]), 3)).toBeUndefined();
    expect(cffCharset(smallCff(ROS, [], [0, 0]), 3)).toHaveLength(3);
    expect(cffCharset(smallCff(ROS, [], [0, 1, 9, 1, 2, 65]), 3)).toBeUndefined();
    // The dictionary ends inside a number, the charset inside a range.
    expect(cffCharset(smallCff([...ROS, 28, 1]), 3)).toHaveLength(3);
    expect(cffCharset(withCharset(2, 0), 4)).toBeUndefined();
  });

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
