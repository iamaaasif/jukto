import { describe, expect, test } from 'vitest';
import { type ItemizeFont, itemize } from '../src/itemize/itemize.ts';
import { scriptOf, splitClusters } from '../src/itemize/script.ts';

const covers = (...ranges: [number, number][]) => ({
  has: (cp: number) => ranges.some(([a, b]) => cp >= a && cp <= b),
});
const bengali: ItemizeFont = covers([0x20, 0x20], [0x0964, 0x0965], [0x0980, 0x09ff], [0x200c, 0x200d]);
const latin: ItemizeFont = covers([0x20, 0x7e]);
const arabic: ItemizeFont = covers([0x20, 0x20], [0x0600, 0x06ff]);
const names = new Map([
  [bengali, 'bn'],
  [latin, 'la'],
  [arabic, 'ar'],
]);
const run = (text: string, fonts: ItemizeFont[], direction: 'auto' | 'ltr' | 'rtl' = 'auto') => {
  const result = itemize(text, fonts, direction);
  return {
    ...result,
    parts: result.runs.map((r) => [text.slice(r.start, r.end), names.get(r.font), r.script, r.level]),
  };
};

describe('scriptOf', () => {
  test('returns ISO 15924 tags from the generated table', () => {
    expect(['ক', 'क', 'த', 'ب', 'ก', 'א', 'A', '한'].map((c) => scriptOf(c.codePointAt(0) as number))).toEqual([
      'Beng',
      'Deva',
      'Taml',
      'Arab',
      'Thai',
      'Hebr',
      'Latn',
      'Hang',
    ]);
  });
  test('treats digits, punctuation and joiners as common', () => {
    expect(['1', ' ', '-', '\u200d', '\u0301', '।'].map((c) => scriptOf(c.codePointAt(0) as number))).toEqual(
      Array(6).fill('Zyyy'),
    );
  });
});

describe('splitClusters', () => {
  const split = (text: string) => {
    const starts = splitClusters(text);
    return starts.map((s, i) => text.slice(s, starts[i + 1] ?? text.length));
  };
  test('keeps a Bangla syllable whole', () => {
    expect(split('ক্ষুদ্র')).toEqual(['ক্ষু', 'দ্র']);
    expect(split('র‍্যাম')).toEqual(['র‍্যা', 'ম']);
  });
  test('keeps marks and surrogate pairs with their base', () => {
    expect(split('e\u0301a😀b')).toEqual(['e\u0301', 'a', '😀', 'b']);
  });
  test('starts at zero even when the text begins with a mark', () => {
    expect(split('ুক')).toEqual(['ু', 'ক']);
  });
});

describe('itemize', () => {
  test('gives common characters the script of the surrounding run', () => {
    expect(run('মোট: ১,২৩৪।', [bengali, latin]).parts.every((p) => p[2] === 'Beng')).toBe(true);
    expect(run('(ab) ', [latin]).parts).toEqual([['(ab) ', 'la', 'Latn', 0]]);
    expect(run('12.5', [latin]).parts).toEqual([['12.5', 'la', 'Zyyy', 0]]);
  });

  test('falls back per cluster and never splits one across fonts', () => {
    expect(run('চালান #123 ok', [bengali, latin]).parts).toEqual(
      [
        ['চালান ', 'bn', 'Beng', 0],
        ['#123', 'la', 'Beng', 0],
        [' ', 'la', 'Beng', 0],
        ['ok', 'la', 'Latn', 0],
      ].reduce<(string | number | undefined)[][]>((out, p) => {
        const last = out[out.length - 1];
        if (last && last[1] === p[1] && last[2] === p[2]) last[0] = `${last[0]}${p[0]}`;
        else out.push([...p]);
        return out;
      }, []),
    );
  });

  test('uses the primary font and reports characters no font covers', () => {
    const result = run('ক☃', [bengali, latin]);
    expect(result.missing).toEqual([0x2603]);
    expect(result.parts.at(-1)?.[1]).toBe('bn');
  });

  test('does not report joiners or direction marks as missing', () => {
    expect(run('a\u200d\u200f\u2060', [latin]).missing).toEqual([]);
  });

  test('runs the bidirectional algorithm only for text that needs it', () => {
    expect(run('abc', [latin]).baseLevel).toBe(0);
    const mixed = run('سلام abc 12', [arabic, latin]);
    expect(mixed.baseLevel).toBe(1);
    expect(mixed.parts.map((p) => [p[0], p[3]])).toEqual([
      ['سلام ', 1],
      ['abc 12', 2],
    ]);
    expect(run('abc سلام', [arabic, latin], 'rtl').baseLevel).toBe(1);
    expect(run('سلام', [arabic], 'ltr').baseLevel).toBe(0);
    expect(run('abc', [latin], 'rtl').parts).toEqual([['abc', 'la', 'Latn', 2]]);
  });
});
