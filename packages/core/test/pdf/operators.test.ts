import { describe, expect, test } from 'vitest';
import { FontUsage } from '../../src/pdf/cids.ts';
import { writeLine } from '../../src/pdf/operators.ts';

const font = { unitsPerEm: 1000, format: 'truetype', advance: (_gid: number) => 250 } as const;
type TestFont = { unitsPerEm: number; format: 'truetype' | 'cff'; advance(gid: number): number };
const glyph = (gid: number, cluster: number, xAdvance: number, xOffset = 0, yOffset = 0) => ({
  gid,
  cluster,
  xAdvance,
  xOffset,
  yOffset,
  unsafeToBreak: false,
});
const write = (
  text: string,
  glyphs: ReturnType<typeof glyph>[],
  { rtl = false, use = font as TestFont, size = 20 } = {},
) => {
  const usage = new FontUsage({ remappable: use.format === 'truetype', glyphCount: 100 });
  const line = { text, runs: [{ font: use, start: 0, end: text.length, rtl, glyphs }] };
  const ops = writeLine(
    line,
    10,
    20.5,
    size,
    () => usage,
    (_f, i) => (i ? `F1_${i}` : 'F1'),
  );
  return { ops, usage };
};

describe('writeLine', () => {
  test('wraps the line in ActualText and resets the text state', () => {
    const { ops } = write('কখ', [glyph(1, 0, 700), glyph(2, 1, 600)]);
    expect(ops).toBe(
      '/Span <</ActualText <FEFF09950996>>> BDC\nBT\n/F1 20 Tf 0 Tc 0 Tw 100 Tz 0 Ts\n1 0 0 1 10 20.5 Tm\n[<00010002>] TJ\nET\nEMC\n',
    );
  });

  test('puts kerning into the width instead of the positions', () => {
    const { ops, usage } = write('কখ', [glyph(1, 0, 650), glyph(2, 1, 600)]);
    expect(ops).toContain('[<00010002>] TJ');
    expect(usage.resources[0]?.get(1)?.width).toBe(650);
  });

  test('draws a syllable with marks as one glyph, with no moves at all', () => {
    const { ops, usage } = write('কুঁখ', [
      glyph(1, 0, 700),
      glyph(3, 1, 0, -300),
      glyph(4, 2, 0, -200, 80),
      glyph(2, 3, 600),
    ]);
    expect(ops).toContain('Tm\n[<00010002>] TJ\nET');
    expect(usage.resources[0]?.get(1)).toMatchObject({ text: 'কুঁ', width: 700 });
  });

  test('widens spaces with a move, so justified text does not need new widths', () => {
    const { ops, usage } = write('ক খ', [glyph(1, 0, 700), glyph(9, 1, 400), glyph(2, 2, 600)]);
    expect(ops).toContain('[<00010002> -150 <0003>] TJ');
    expect(usage.resources[0]?.get(2)?.width).toBe(250);
  });

  test('raises single glyphs with Ts and resets it', () => {
    expect(write('কখ', [glyph(1, 0, 700, 0, 120), glyph(2, 1, 600)]).ops).toContain(
      'Tm\n2.4 Ts\n[<0001>] TJ\n0 Ts\n[<0002>] TJ\nET',
    );
    expect(write('ক', [glyph(1, 0, 700, 0, 120)]).ops).toContain('[<0001>] TJ\n0 Ts\nET');
  });

  test('leaves ActualText out of lines with right-to-left text, which readers would reverse', () => {
    const { ops, usage } = write('اب', [glyph(2, 1, 500), glyph(1, 0, 300)], { rtl: true });
    expect(ops).not.toContain('ActualText');
    expect(ops.startsWith('BT\n')).toBe(true);
    expect(ops.endsWith('TJ\nET\n')).toBe(true);
    expect([1, 2].map((cid) => usage.resources[0]?.get(cid)?.text)).toEqual(['ب', 'ا']);
  });

  test('moves only forward through right-to-left marks', () => {
    const { ops, usage } = write('بَ', [glyph(7, 1, 0, 200, 50), glyph(5, 0, 800)], {
      rtl: true,
      use: { ...font, format: 'cff' },
    });
    expect(ops).toContain('[<0005>] TJ\n1 Ts\n[50 <0007>] TJ\n0 Ts');
    expect(usage.resources[0]?.get(5)).toMatchObject({ text: '\u064e', width: 250 });
    expect(usage.resources[0]?.get(7)).toMatchObject({ text: 'ب', width: 600 });
  });

  test('steps back when a glyph starts before the one it follows', () => {
    const { ops } = write('কখ', [glyph(1, 0, 100), glyph(2, 1, 600, -300)]);
    expect(ops).toContain('[<0001> 201 <0002>] TJ');
  });

  test('keeps the own width of CFF glyphs for small differences only', () => {
    const cff = { ...font, format: 'cff' } as const;
    const { ops, usage } = write('abab', [glyph(1, 0, 240), glyph(2, 1, 260), glyph(1, 2, 400), glyph(2, 3, 250)], {
      use: cff,
    });
    expect(usage.resources[0]?.get(1)?.width).toBe(250);
    expect(usage.resources[1]?.get(1)?.width).toBe(400);
    expect(ops).toContain('[<0001> 10 <0002>');
    expect(ops).toContain('/F1_1 20 Tf\n');
  });

  test('never writes a glyph with text and no width, which makes pdf.js add a space', () => {
    const cff = { ...font, format: 'cff' } as const;
    const { ops, usage } = write('ব্র', [glyph(1, 0, 600), glyph(2, 1, 0, -601), glyph(3, 1, 0)], { use: cff });
    expect([1, 2, 3].map((cid) => usage.resources[0]?.get(cid)?.width)).toEqual([1, 601, 1]);
    expect(ops).toContain('[<0001> 2 <00020003>] TJ');
  });

  test('does not let rounding drift along a long line', () => {
    const third = { ...font, unitsPerEm: 2048 };
    const { ops, usage } = write(
      'ক'.repeat(300),
      Array.from({ length: 300 }, (_, i) => glyph(1, i, 1001)),
      { use: third },
    );
    const width = usage.resources[0]?.get(1)?.width as number;
    const moves = [...ops.matchAll(/ (-?\d+) </g)].reduce((sum, m) => sum + Number(m[1]), 0);
    expect(Math.abs(width * 299 - moves - (1001 * 1000 * 299) / 2048)).toBeLessThanOrEqual(2);
  });

  test('writes nothing for a line without glyphs', () => {
    expect(write('', []).ops).toBe('');
  });

  test('switches font resources inside a line', () => {
    const a = { ...font };
    const b = { ...font };
    const usage = () => new FontUsage({ remappable: true, glyphCount: 100 });
    const usages = new Map([
      [a, usage()],
      [b, usage()],
    ]);
    const ops = writeLine(
      {
        text: 'কa',
        runs: [
          { font: a, start: 0, end: 1, rtl: false, glyphs: [glyph(1, 0, 700)] },
          { font: b, start: 1, end: 2, rtl: false, glyphs: [glyph(1, 1, 500)] },
        ],
      },
      0,
      0,
      10,
      (f) => usages.get(f) as FontUsage,
      (f) => (f === a ? 'A' : 'B'),
    );
    expect(ops).toContain('/A 10 Tf 0 Tc 0 Tw 100 Tz 0 Ts');
    expect(ops).toContain('[<0001>] TJ\n/B 10 Tf\n[<0001>] TJ');
  });
});
