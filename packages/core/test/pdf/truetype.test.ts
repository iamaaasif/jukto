import { describe, expect, test } from 'vitest';
import { type FontName, fontBytes } from '../../../../tests/support/fonts.ts';
import { Subsetter } from '../../src/subset/subsetter.ts';
import { addCompositeGlyphs } from '../../src/subset/truetype.ts';
import { HarfBuzz } from '../../src/wasm/harfbuzz.ts';
import { loadModule } from '../../src/wasm/source.ts';
import { readTrueType } from '../sfnt-tools.ts';

const subset = async (name: FontName, gids: number[]) =>
  (await Subsetter.create(await loadModule(undefined, 'subset'))).subset(fontBytes(name), 0, gids, false);

describe('addCompositeGlyphs', () => {
  test('appends glyphs that reuse the outlines of their parts', async () => {
    const base = await subset('Noto Sans Bengali', [40, 41]);
    const before = readTrueType(base);
    const { bytes, firstGid } = addCompositeGlyphs(base, [
      {
        parts: [
          { gid: 40, x: 0, y: 0 },
          { gid: 41, x: 300, y: -20 },
        ],
        width: 750,
      },
      { parts: [{ gid: 41, x: -5, y: 7 }], width: 100 },
    ]);
    const after = readTrueType(bytes);
    expect(firstGid).toBe(before.count);
    expect(after.count).toBe(before.count + 2);
    const glyph = after.glyph(firstGid)!;
    expect(glyph.getInt16(0)).toBe(-1);
    expect(glyph.getUint16(12)).toBe(40);
    const boxes = [40, 41].map((g) => [2, 4, 6, 8].map((o) => before.glyph(g)!.getInt16(o)));
    expect([2, 4, 6, 8].map((o) => glyph.getInt16(o))).toEqual([
      Math.min(boxes[0]![0]!, boxes[1]![0]! + 300),
      Math.min(boxes[0]![1]!, boxes[1]![1]! - 20),
      Math.max(boxes[0]![2]!, boxes[1]![2]! + 300),
      Math.max(boxes[0]![3]!, boxes[1]![3]! - 20),
    ]);
    expect(after.advance(firstGid)).toBe(750);
    // Renderers shift outlines by (xMin - lsb), so the two must agree.
    expect(after.lsb(firstGid)).toBe(glyph.getInt16(2));
    for (const g of [0, 40, 41]) {
      expect(after.length(g)).toBe(before.length(g));
      expect(after.advance(g)).toBe(before.advance(g));
    }
    expect(after.t.maxp!.getUint16(28)).toBeGreaterThanOrEqual(2);
    expect(after.t.maxp!.getUint16(30)).toBeGreaterThanOrEqual(1);
  });

  test('scales the width to the units of the font', async () => {
    const base = await subset('Inter', [40]);
    const { bytes, firstGid } = addCompositeGlyphs(base, [{ parts: [{ gid: 40, x: 0, y: 0 }], width: 500 }]);
    expect(readTrueType(bytes).advance(firstGid)).toBe(1024);
  });

  test('pads tables of any length, and their checksums', async () => {
    const bengali = fontBytes('Noto Sans Bengali');
    const directory = new DataView(bengali.buffer, bengali.byteOffset);
    const record = Array.from({ length: directory.getUint16(4) }, (_, i) => 12 + i * 16).find(
      (at) => String.fromCharCode(...bengali.subarray(at, at + 4)) === 'prep',
    )!;
    for (const length of [4, 5, 6, 7]) {
      const font = bengali.slice();
      new DataView(font.buffer).setUint32(record + 12, length);
      const { bytes } = addCompositeGlyphs(font, []);
      expect(bytes.length % 4).toBe(0);
      let sum = 0;
      for (let i = 0; i < bytes.length; i += 4) sum = (sum + new DataView(bytes.buffer).getUint32(i)) >>> 0;
      expect(sum).toBe(0xb1b0afba);
      expect(readTrueType(bytes).t.prep!.byteLength).toBe(length);
    }
  });

  test('makes an empty glyph out of empty parts', async () => {
    const base = await subset('Noto Sans Bengali', [3]);
    const { bytes, firstGid } = addCompositeGlyphs(base, [
      {
        parts: [
          { gid: 3, x: 0, y: 0 },
          { gid: 3, x: 10, y: 0 },
        ],
        width: 260,
      },
    ]);
    expect(readTrueType(bytes).length(firstGid)).toBe(0);
  });

  test('drops tables that list every glyph, so counts always agree', () => {
    const { bytes } = addCompositeGlyphs(fontBytes('Inter'), [{ parts: [{ gid: 40, x: 0, y: 0 }], width: 1 }]);
    expect(Object.keys(readTrueType(bytes).t).sort()).toEqual(
      expect.arrayContaining(['glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp']),
    );
    for (const gone of ['gvar', 'fvar', 'HVAR', 'GSUB', 'post', 'cmap'])
      expect(readTrueType(bytes).t).not.toHaveProperty(gone);
  });

  test('gives HarfBuzz a font it can read back', async () => {
    const base = await subset('Noto Sans Bengali', [40, 41]);
    const { bytes, firstGid } = addCompositeGlyphs(base, [
      {
        parts: [
          { gid: 40, x: 0, y: 0 },
          { gid: 41, x: 1, y: 2 },
        ],
        width: 640,
      },
    ]);
    const hb = await HarfBuzz.create(await loadModule(undefined, 'shape'));
    expect(hb.advance(hb.openFont(bytes, 0), firstGid)).toBe(640);
  });
});
