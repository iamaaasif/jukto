import { describe, expect, test } from 'vitest';
import { type FontName, fontBytes } from '../../../../tests/support/fonts.ts';
import { Subsetter } from '../../src/subset/subsetter.ts';
import { addCompositeGlyphs } from '../../src/subset/truetype.ts';
import { HarfBuzz } from '../../src/wasm/harfbuzz.ts';
import { loadModule } from '../../src/wasm/source.ts';

const parse = (font: Uint8Array) => {
  const v = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const t: Record<string, DataView> = {};
  for (let i = 0; i < v.getUint16(4); i++) {
    const r = 12 + i * 16;
    t[String.fromCharCode(...font.subarray(r, r + 4))] = new DataView(
      font.buffer,
      font.byteOffset + v.getUint32(r + 8),
      v.getUint32(r + 12),
    );
  }
  const count = t.maxp!.getUint16(4);
  const long = t.head!.getInt16(50) === 1;
  const loca = (g: number) => (long ? t.loca!.getUint32(g * 4) : t.loca!.getUint16(g * 2) * 2);
  const hMetrics = t.hhea!.getUint16(34);
  return {
    t,
    count,
    length: (g: number) => loca(g + 1) - loca(g),
    glyph: (g: number) =>
      loca(g + 1) > loca(g)
        ? new DataView(t.glyf!.buffer, t.glyf!.byteOffset + loca(g), loca(g + 1) - loca(g))
        : undefined,
    advance: (g: number) => t.hmtx!.getUint16(Math.min(g, hMetrics - 1) * 4),
    lsb: (g: number) =>
      g < hMetrics ? t.hmtx!.getInt16(g * 4 + 2) : t.hmtx!.getInt16(hMetrics * 4 + (g - hMetrics) * 2),
  };
};
const subset = async (name: FontName, gids: number[]) =>
  (await Subsetter.create(await loadModule(undefined, 'subset'))).subset(fontBytes(name), 0, gids, false);

describe('addCompositeGlyphs', () => {
  test('appends glyphs that reuse the outlines of their parts', async () => {
    const base = await subset('Noto Sans Bengali', [40, 41]);
    const before = parse(base);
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
    const after = parse(bytes);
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
    expect(parse(bytes).advance(firstGid)).toBe(1024);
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
    expect(parse(bytes).length(firstGid)).toBe(0);
  });

  test('drops tables that list every glyph, so counts always agree', () => {
    const { bytes } = addCompositeGlyphs(fontBytes('Inter'), [{ parts: [{ gid: 40, x: 0, y: 0 }], width: 1 }]);
    expect(Object.keys(parse(bytes).t).sort()).toEqual(
      expect.arrayContaining(['glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp']),
    );
    for (const gone of ['gvar', 'fvar', 'HVAR', 'GSUB', 'post', 'cmap'])
      expect(parse(bytes).t).not.toHaveProperty(gone);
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
