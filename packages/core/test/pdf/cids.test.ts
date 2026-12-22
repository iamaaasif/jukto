import { describe, expect, test } from 'vitest';
import { FontUsage } from '../../src/pdf/cids.ts';

const one = (gid: number) => [{ gid, x: 0, y: 0 }];

describe('TrueType character IDs', () => {
  const usage = (glyphCount = 100) => new FontUsage({ remappable: true, glyphCount });

  test('reuse a CID only for the same glyph, text and width', () => {
    const u = usage();
    const a = u.code(one(5), 'ক', 700);
    expect(a).toEqual({ resource: 0, cid: 1 });
    expect(u.code(one(5), 'ক', 700)).toEqual(a);
    expect(u.code(one(5), 'খ', 700)).toEqual({ resource: 0, cid: 2 });
    expect(u.code(one(5), 'ক', 650)).toEqual({ resource: 0, cid: 3 });
    expect(u.resources).toHaveLength(1);
    expect([...u.glyphs]).toEqual([5]);
    expect(u.composites).toEqual([]);
  });

  test('give glyphs drawn together one CID and one new glyph', () => {
    const u = usage(100);
    const parts = [...one(5), { gid: 6, x: 400, y: -20 }];
    const a = u.code(parts, 'কু', 700);
    expect(u.code(parts, 'কু', 700)).toEqual(a);
    const wider = u.code(parts, 'কু', 720);
    expect(wider).not.toEqual(a);
    // One per width, so that the font's own advance equals the PDF's.
    expect(u.composites).toEqual([
      { parts, width: 700 },
      { parts, width: 720 },
    ]);
    expect(u.resources[0]?.get(a.cid)).toMatchObject({ composite: 0, text: 'কু', width: 700 });
    expect(u.resources[0]?.get(wider.cid)).toMatchObject({ composite: 1, width: 720 });
    expect([...u.glyphs]).toEqual([5, 6]);
  });

  test('copy a glyph whose width differs from the font, for the same reason', () => {
    const u = usage();
    u.code(one(5), 'ক', 700, 700);
    u.code(one(5), 'ক', 650, 700);
    u.code(one(5), 'খ', 650, 700);
    expect(u.composites).toEqual([{ parts: one(5), width: 650 }]);
    expect([1, 2, 3].map((cid) => u.resources[0]?.get(cid)?.composite)).toEqual([undefined, 0, 0]);
    const locked = new FontUsage({ remappable: true, glyphCount: 9, composable: false });
    locked.code(one(5), 'ক', 650, 700);
    expect(locked.composites).toEqual([]);
  });

  test('stop composing when the font has no glyph IDs left', () => {
    const u = usage(65533);
    const pair = (x: number) => [...one(1), { gid: 2, x, y: 0 }];
    expect(u.canCompose()).toBe(true);
    expect(u.canCompose()).toBe(true);
    // Two are promised already, and a line is planned before it is written.
    expect(u.canCompose()).toBe(false);
    u.code(pair(1), 'a', 1);
    u.code(pair(2), 'b', 1);
    u.code(one(3), 'c', 5, 9);
    expect(u.composites).toHaveLength(2);
  });

  test('start another resource after 65,535 CIDs', () => {
    const u = usage();
    for (let i = 1; i <= 65535; i++) expect(u.code(one(1), `t${i}`, 1).cid).toBe(i);
    expect(u.code(one(1), 'more', 1)).toEqual({ resource: 1, cid: 1 });
    expect(u.code(one(1), 't1', 1)).toEqual({ resource: 0, cid: 1 });
  });
});

describe('CFF character IDs', () => {
  const usage = (cidOf?: (gid: number) => number) => new FontUsage({ remappable: false, glyphCount: 100, cidOf });
  test('are the glyph IDs, with a second resource for a second text or width', () => {
    const u = usage();
    expect(u.code(one(7), 'a', 500)).toEqual({ resource: 0, cid: 7 });
    expect(u.code(one(7), 'b', 500)).toEqual({ resource: 1, cid: 7 });
    expect(u.code(one(7), 'a', 0)).toEqual({ resource: 2, cid: 7 });
    expect(u.code(one(8), 'b', 500)).toEqual({ resource: 0, cid: 8 });
    expect(u.code(one(7), 'b', 500)).toEqual({ resource: 1, cid: 7 });
  });
  test('follow the charset of CID-keyed fonts', () => {
    expect(usage((gid) => gid + 100).code(one(7), 'a', 500)).toEqual({ resource: 0, cid: 107 });
  });
  test('use one shared text for missing glyphs, so they do not cost a resource each', () => {
    const u = usage();
    expect(u.code(one(0), 'x', 500)).toEqual(u.code(one(0), 'y', 500));
  });
  test('never compose', () => {
    expect(usage().canCompose()).toBe(false);
  });
});
