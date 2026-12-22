import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { fontBytes } from '../../../tests/support/fonts.ts';
import { createJukto } from '../src/index.ts';
import { multiplying, withTables } from './sfnt-tools.ts';

const drawAt = { x: 0, y: 0, fontKey: () => 'F' };

test('a font given as a Buffer is copied, so that whole-font embedding cannot damage it', async () => {
  const jukto = await createJukto({ onWarning: () => {} });
  const file = readFileSync('fonts/NotoSansBengali-Regular.ttf');
  const before = Buffer.from(new Uint8Array(file));
  jukto.registerFont('B', file);
  const make = async () => {
    const doc = jukto.createDocument({ subset: false });
    doc.drawText('ক্ষুদ্র উদ্যোক্তা', 0, 0, { ...drawAt, font: 'B', size: 12 });
    return (await doc.finalize()).flatMap((f) => f.objects.map((o) => o.stream?.length ?? 0));
  };
  const first = await make();
  expect(await make()).toEqual(first);
  expect(file.equals(before)).toBe(true);
  jukto.dispose();
});

test('wrapping takes time in proportion to the text', async () => {
  const jukto = await createJukto({ cacheSize: 0 });
  jukto.registerFont('B', fontBytes('Noto Sans Bengali'));
  const words = 'ক্ষুদ্র উদ্যোক্তার চালান, মোট মূল্য '.repeat(5000);
  const start = performance.now();
  const { lines } = jukto.layout(words, { font: 'B', size: 12, maxWidth: 100 });
  expect(lines.length).toBeGreaterThan(5000);
  // It took more than 15 seconds when every line looked at every glyph.
  expect(performance.now() - start).toBeLessThan(5000);
  jukto.dispose();
}, 60_000);

test('the memory for shaped text is limited by its size, not only by the number of texts', async () => {
  const { LruCache } = await import('../src/shape/cache.ts');
  const cache = new LruCache<string>(3, 10);
  cache.set('a', 'A', 4);
  cache.set('b', 'B', 4);
  cache.set('c', 'C', 4);
  expect([cache.get('a'), cache.get('b'), cache.get('c')]).toEqual([undefined, 'B', 'C']);
  // One that takes more than a quarter of the room would push out too much.
  cache.set('big', 'X', 9);
  expect([cache.get('big'), cache.get('c')]).toEqual([undefined, 'C']);
  cache.set('d', 'D', 1);
  cache.set('e', 'E', 1);
  expect([cache.get('b'), cache.get('c'), cache.get('d'), cache.get('e')]).toEqual([undefined, 'C', 'D', 'E']);
});

test('characters that HarfBuzz draws with others of the font are not missing', async () => {
  const warnings: string[] = [];
  const jukto = await createJukto({ onWarning: (message) => warnings.push(message) });
  const hind = jukto.registerFont('Hind', fontBytes('Hind Siliguri'));
  jukto.registerFont('Latin', fontBytes('Noto Sans'), { fallback: true });
  // The font has é, but not the accent alone, and no special spaces.
  expect([hind.has(0xe9), hind.has(0x301), hind.has(0x2009)]).toEqual([true, false, false]);
  for (const text of ['cafe\u0301s', 'মোট\u2009মূল্য', '৳\u202f১২', 'ক\u00a0খ']) {
    const line = jukto.shape(text, { font: 'Hind', size: 10 });
    expect(line.missing, text).toEqual([]);
    expect(new Set(line.runs.map((r) => r.font.name)), text).toEqual(new Set(['Hind']));
    expect(
      line.runs.every((r) => r.glyphs.every((g) => g.gid !== 0)),
      text,
    ).toBe(true);
  }
  jukto.dispose();
});

test('a line that ends at a soft hyphen shows one, and the text stays the same', async () => {
  const jukto = await createJukto();
  const font = jukto.registerFont('Latin', fontBytes('Noto Sans'));
  const options = { font: 'Latin', size: 12, maxWidth: 40 };
  const { lines } = jukto.layout('auto\u00admobile', options);
  const plain = jukto.layout('auto-mobile', options).lines;
  expect(lines.map((l) => l.text)).toEqual(['auto\u00ad', 'mobile']);
  const drawn = (line: (typeof lines)[number]) =>
    line.runs
      .flatMap((r) => r.glyphs.map((g) => g.gid))
      .filter((gid) => gid !== jukto.shape(' ', options).runs[0]?.glyphs[0]?.gid);
  const hyphen = jukto.shape(font.has(0x2010) ? '\u2010' : '-', options);
  expect(drawn(lines[0]!).at(-1)).toBe(hyphen.runs[0]?.glyphs[0]?.gid);
  expect(lines[0]!.width).toBeCloseTo(jukto.measure('auto', options).width + hyphen.width, 5);
  expect(lines[0]!.width).toBeLessThanOrEqual(40);
  expect(plain).toHaveLength(2);
  // On one line, and at the end of the text, it stays invisible.
  const wide = jukto.layout('auto\u00admobile', { ...options, maxWidth: 400 }).lines;
  expect(wide[0]!.width).toBeCloseTo(jukto.measure('automobile', options).width, 5);
  expect(jukto.measure('auto\u00ad', options).width).toBeCloseTo(jukto.measure('auto', options).width, 5);
  jukto.dispose();
});

test('many languages and features neither fill the memory nor slow down shaping', async () => {
  const jukto = await createJukto({ cacheSize: 0 });
  jukto.registerFont('Latin', fontBytes('Noto Sans'));
  const options = { font: 'Latin', size: 12 };
  const reference = jukto.shape('office', { ...options, features: { liga: false } });
  const memory = jukto.memoryBytes;
  const start = performance.now();
  for (let i = 0; i < 6000; i++) {
    jukto.shape('ab', { ...options, features: { kern: i + 2 }, language: `x-${i.toString(36)}` });
  }
  // It took 74 seconds for 30,000 languages.
  expect(performance.now() - start).toBeLessThan(6000);
  expect(jukto.memoryBytes - memory).toBeLessThan(4 * 1024 * 1024);
  expect(jukto.shape('office', { ...options, features: { liga: false } })).toEqual(reference);
  jukto.dispose();
}, 60_000);

test('dispose() lets go of the memory, also when the instance is kept', async () => {
  const jukto = await createJukto();
  const font = jukto.registerFont('Latin', fontBytes('Noto Sans'));
  expect(jukto.memoryBytes).toBeGreaterThan(0);
  jukto.dispose();
  expect(jukto.memoryBytes).toBe(0);
  expect(() => jukto.shape('a', { font: 'Latin', size: 1 })).toThrow(/disposed/);
  // The handle still describes the font.
  expect(font.has(0x41)).toBe(true);
});

test('a font that makes thousands of glyphs from one character is refused', async () => {
  const jukto = await createJukto();
  const latin = fontBytes('Noto Sans');
  jukto.registerFont('Latin', latin);
  const glyph = jukto.shape('a', { font: 'Latin', size: 1 }).runs[0]!.glyphs[0]!.gid;
  jukto.registerFont('Bomb', multiplying(latin, glyph, 128, 3));
  expect(() => jukto.shape('a', { font: 'Bomb', size: 1 })).toThrow(
    expect.objectContaining({ code: 'FONT_INVALID', message: expect.stringContaining('glyphs') }),
  );
  jukto.registerFont('Eight', multiplying(latin, glyph, 8));
  expect(jukto.shape('a'.repeat(100), { font: 'Eight', size: 1 }).runs[0]!.glyphs).toHaveLength(800);
  jukto.dispose();
});

test('a font can claim every character without taking much memory', async () => {
  const jukto = await createJukto();
  const latin = fontBytes('Noto Sans');
  // One range of 256 characters after the other, all with the same glyph.
  const ranges = 0x110000 / 256;
  const cmap = new Uint8Array(28 + ranges * 12);
  const view = new DataView(cmap.buffer);
  view.setUint16(2, 1);
  view.setUint32(4, 0x0003000a);
  for (const [i, n] of [12, 0x000d0000, 16 + ranges * 12, 0, ranges].entries()) view.setUint32(8 + i * 4, n);
  for (let i = 0; i < ranges; i++) {
    for (const [k, n] of [i * 256, i * 256 + 255, 5].entries()) view.setUint32(28 + i * 12 + k * 4, n);
  }
  const all = withTables(latin, { cmap });
  const before = process.memoryUsage();
  const fonts = Array.from({ length: 20 }, (_, i) => jukto.registerFont(`All ${i}`, all));
  const after = process.memoryUsage();
  expect(fonts.every((f) => f.has(0) && f.has(0x995) && f.has(0x10ffff) && !f.has(0x110000) && !f.has(-1))).toBe(true);
  // Sets of numbers took 40 MB for each font.
  expect(after.heapUsed + after.arrayBuffers - before.heapUsed - before.arrayBuffers).toBeLessThan(200 * 1024 * 1024);
  jukto.dispose();
});
