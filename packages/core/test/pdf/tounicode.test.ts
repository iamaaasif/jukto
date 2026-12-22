import { expect, test } from 'vitest';
import { widthArray } from '../../src/pdf/font-objects.ts';
import { formatNumber } from '../../src/pdf/number.ts';
import { toUnicodeCMap, utf16Hex } from '../../src/pdf/tounicode.ts';

test('utf16Hex writes big-endian UTF-16 with surrogate pairs', () => {
  expect(utf16Hex('ক😀')).toBe('0995D83DDE00');
});

test('toUnicodeCMap maps each CID, at most 100 per block', () => {
  const entries = Array.from({ length: 250 }, (_, i) => [i + 1, i === 0 ? 'ক' : 'ক্ষ'] as const);
  const cmap = toUnicodeCMap(entries);
  expect(cmap.match(/(\d+) beginbfchar/g)).toEqual(['100 beginbfchar', '100 beginbfchar', '50 beginbfchar']);
  expect(cmap).toContain('<0001> <0995>');
  expect(cmap).toContain('<0002> <099509CD09B7>');
  expect(cmap).toContain('begincodespacerange\n<0000> <FFFF>');
});

test('widthArray groups consecutive CIDs', () => {
  expect(
    widthArray([
      [1, 500],
      [2, 600],
      [173, 0],
      [5, 1],
    ]),
  ).toEqual([1, [500, 600], 5, [1], 173, [0]]);
  expect(widthArray([])).toEqual([]);
});

test('formatNumber never uses exponents or negative zero', () => {
  expect([1, 1.5, -2.25, 0.0004, -0.0004, 1e-9, 12.34567, 1e21, -0].map(formatNumber)).toEqual([
    '1',
    '1.5',
    '-2.25',
    '0',
    '0',
    '0',
    '12.346',
    '1000000000000000000000',
    '0',
  ]);
});
