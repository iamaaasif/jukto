import { describe, expect, test } from 'vitest';
import { drawablePieces } from '../../src/pdf/pieces.ts';

const g = (gid: number, cluster: number, xAdvance = 100, xOffset = 0, yOffset = 0) => ({
  gid,
  cluster,
  xAdvance,
  xOffset,
  yOffset,
  unsafeToBreak: false,
});
type G = ReturnType<typeof g>;
const pieces = (text: string, glyphs: G[], { rtl = false, compose = true } = {}) =>
  drawablePieces({ start: 0, end: text.length, rtl, glyphs }, text, () => compose);
const brief = (list: ReturnType<typeof pieces>) =>
  list.map((p) => [p.text, p.x, p.y, ...p.parts.map((q) => (q.x || q.y ? `${q.gid}@${q.x},${q.y}` : q.gid))]);

describe('left to right, composing', () => {
  test('a syllable of several glyphs is one piece', () => {
    expect(brief(pieces('মোট', [g(1, 0, 400), g(2, 0, 700), g(3, 0, 260), g(4, 2, 500)]))).toEqual([
      ['মো', 0, 0, 1, '2@400,0', '3@1100,0'],
      ['ট', 1360, 0, 4],
    ]);
  });
  test('marks in clusters of their own join the letter before them', () => {
    expect(brief(pieces('ক্ষুঁক', [g(1, 0, 700), g(2, 3, 0, -300, -10), g(3, 4, 0, -200, 90), g(4, 5, 600)]))).toEqual([
      ['ক্ষুঁ', 0, 0, 1, '2@400,-10', '3@500,90'],
      ['ক', 700, 0, 4],
    ]);
  });
  test('a single glyph keeps its offsets as a position', () => {
    expect(brief(pieces('ab', [g(1, 0, 500, 20, 30), g(2, 1, 400)]))).toEqual([
      ['a', 20, 30, 1],
      ['b', 500, 0, 2],
    ]);
  });
  test('a joiner stays with the character before it', () => {
    expect(brief(pieces('র\u200d্যা', [g(1, 0), g(2, 0), g(3, 4)]))).toEqual([
      ['র\u200d্যা', 0, 0, 1, '2@100,0', '3@200,0'],
    ]);
  });
  test('a mark at the start of a run stands alone', () => {
    expect(brief(pieces('ুক', [g(9, 0, 0), g(1, 1)]))).toEqual([
      ['ু', 0, 0, 9],
      ['ক', 0, 0, 1],
    ]);
  });
});

describe('right to left', () => {
  test('keeps one character per piece, drawn base first, characters in visual order', () => {
    // بَت: visually ت, then fatha, then ب.
    expect(brief(pieces('بَت', [g(3, 2, 900), g(7, 1, 0, 200, 50), g(5, 0, 800)], { rtl: true }))).toEqual([
      ['ت', 0, 0, 3],
      ['\u064e', 900, 0, 5],
      ['ب', 1100, 50, 7],
    ]);
  });
  test('merges glyphs without a character into their neighbour', () => {
    // One letter drawn as dots + skeleton.
    expect(brief(pieces('ب', [g(8, 0, 0, 250, -60), g(5, 0, 800)], { rtl: true }))).toEqual([
      ['ب', 0, 0, '8@250,-60', 5],
    ]);
  });
});

describe('without composing', () => {
  test('shares characters between glyphs; surplus glyphs copy as a zero-width space', () => {
    expect(brief(pieces('মো', [g(1, 0, 400), g(2, 0, 700), g(3, 0, 260)], { compose: false }))).toEqual([
      ['ম', 0, 0, 1],
      ['ো', 400, 0, 2],
      ['\u200b', 1100, 0, 3],
    ]);
  });
});

test('falls back for one syllable when it cannot be composed', () => {
  const run = { start: 0, end: 3, rtl: false, glyphs: [g(1, 0), g(2, 0), g(1, 2)] };
  const list = drawablePieces(run, 'কিক', (parts) => parts.length < 2);
  expect(brief(list)).toEqual([
    ['ক', 0, 0, 1],
    ['ি', 100, 0, 2],
    ['ক', 200, 0, 1],
  ]);
});
