import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { differencesOf, readGolden } from './support/golden.ts';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'jukto-diff-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const golden = (id: string): PNG => readGolden(id) as PNG;
/** The image with a black square that does not belong there. */
const spoilt = (id: string): PNG => {
  const image = golden(id);
  for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) image.data.set([0, 0, 0, 255], (y * image.width + x) * 4);
  return image;
};

test('pictures of a wrong page are kept: now, golden and where they differ', () => {
  const differences = differencesOf('pdf-lib (fork)', dir);
  differences.keep('bn-spike', spoilt('bn-spike'));
  const folder = join(dir, 'pdf-lib-fork');
  expect(readdirSync(folder).sort()).toEqual(['bn-spike.diff.png', 'bn-spike.golden.png', 'bn-spike.now.png']);
  const read = (name: string): PNG => PNG.sync.read(readFileSync(join(folder, name)));
  expect(read('bn-spike.now.png').data.equals(spoilt('bn-spike').data)).toBe(true);
  expect(read('bn-spike.golden.png').data.equals(golden('bn-spike').data)).toBe(true);
  // pixelmatch marks what differs in red.
  expect([...read('bn-spike.diff.png').data.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
});

test('a page of another size, or without a golden image, is kept without a difference', () => {
  const differences = differencesOf('jspdf', dir);
  differences.keep('bn-spike', new PNG({ width: 3, height: 3 }));
  differences.keep('no-such-case', new PNG({ width: 3, height: 3 }));
  expect(readdirSync(join(dir, 'jspdf')).sort()).toEqual([
    'bn-spike.golden.png',
    'bn-spike.now.png',
    'no-such-case.now.png',
  ]);
});

test('pictures of an earlier run go away, those of other libraries stay', () => {
  differencesOf('jspdf', dir).keep('bn-spike', spoilt('bn-spike'));
  differencesOf('pdfkit', dir).keep('bn-spike', spoilt('bn-spike'));
  differencesOf('jspdf', dir);
  expect(readdirSync(dir)).toEqual(['pdfkit']);
});
