import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { fontBytes } from '../../../tests/support/fonts.ts';
import { createJukto, type Jukto, JuktoFontError } from '../src/index.ts';
import { patchTable, readTrueType, toCollection } from './sfnt-tools.ts';

let jukto: Jukto;
beforeAll(async () => {
  jukto = await createJukto();
});
afterAll(() => jukto.dispose());

describe('registerFont', () => {
  test('reads names and metrics from the font tables', () => {
    const font = jukto.registerFont('bn', fontBytes('Noto Sans Bengali'));
    expect(font).toMatchObject({
      name: 'bn',
      postScriptName: 'NotoSansBengali-Regular',
      unitsPerEm: 1000,
      format: 'truetype',
      italicAngle: 0,
      weight: 400,
    });
    expect(font.ascent).toBeGreaterThan(700);
    expect(font.descent).toBeLessThan(-200);
    expect(font.capHeight).toBeGreaterThan(600);
  });

  test('knows which characters the font covers', () => {
    const font = jukto.registerFont('bn-cover', fontBytes('Noto Sans Bengali'));
    expect(font.has(0x0995)).toBe(true);
    expect(font.has(0x0e01)).toBe(false);
  });

  test('detects CFF outlines', () => {
    expect(jukto.registerFont('otf', fontBytes('Noto Sans Bengali OTF')).format).toBe('cff');
    expect(jukto.registerFont('cid', fontBytes('Noto Sans KR')).format).toBe('cff');
  });

  test('accepts an ArrayBuffer and keeps its own copy of the bytes', () => {
    const bytes = fontBytes('Noto Sans Bengali');
    jukto.registerFont('copy', bytes.buffer as ArrayBuffer);
    bytes.fill(0);
    expect(jukto.shape('ক্ষ', { font: 'copy', size: 10 }).runs[0]?.glyphs[0]?.gid).toBeGreaterThan(0);
  });

  test('opens one face of a collection by index', () => {
    const ttc = toCollection([fontBytes('Noto Sans Thai'), fontBytes('Noto Sans Hebrew')]);
    expect(jukto.registerFont('ttc0', ttc).postScriptName).toBe('NotoSansThai-Regular');
    expect(jukto.registerFont('ttc1', ttc, { index: 1 }).postScriptName).toBe('NotoSansHebrew-Regular');
    expect(() => jukto.registerFont('ttc2', ttc, { index: 2 })).toThrow(JuktoFontError);
  });

  test('re-registering the same bytes under a name returns the same handle', () => {
    const a = jukto.registerFont('same', fontBytes('Noto Sans Thai'));
    expect(jukto.registerFont('same', fontBytes('Noto Sans Thai'))).toBe(a);
    expect(() => jukto.registerFont('same', fontBytes('Noto Sans Hebrew'))).toThrow(
      expect.objectContaining({ code: 'FONT_NAME_TAKEN' }),
    );
  });

  test('rejects oversized, damaged and unsupported files with typed errors', async () => {
    const small = await createJukto({ limits: { maxFontBytes: 1000 } });
    expect(() => small.registerFont('big', fontBytes('Noto Sans Thai'))).toThrow(
      expect.objectContaining({ code: 'FONT_TOO_LARGE' }),
    );
    small.dispose();
    expect(() => jukto.registerFont('junk', new Uint8Array(500))).toThrow(JuktoFontError);
    expect(() => jukto.registerFont('empty', new Uint8Array(0))).toThrow(JuktoFontError);
    expect(() => jukto.registerFont('cut', fontBytes('Noto Sans Thai').slice(0, 3000))).toThrow(JuktoFontError);
    const woff = new Uint8Array(64);
    woff.set(new TextEncoder().encode('wOF2'));
    expect(() => jukto.registerFont('woff', woff)).toThrow(/WOFF/);
  });

  test('refuses restricted-licence fonts and warns for preview-and-print ones', async () => {
    const onWarning = vi.fn();
    const strict = await createJukto({ onWarning });
    const withFsType = (v: number) => patchTable(fontBytes('Noto Sans Thai'), 'OS/2', (view) => view.setUint16(8, v));
    expect(() => strict.registerFont('restricted', withFsType(2))).toThrow(
      expect.objectContaining({ code: 'FONT_EMBEDDING_RESTRICTED' }),
    );
    expect(() => strict.registerFont('bitmap', withFsType(0x200))).toThrow(
      expect.objectContaining({ code: 'FONT_EMBEDDING_RESTRICTED' }),
    );
    strict.registerFont('preview', withFsType(4));
    expect(onWarning).toHaveBeenCalledOnce();
    expect(onWarning.mock.calls[0]?.[0]).toMatch(/preview/i);
    strict.dispose();
  });
});

describe('removeFont', () => {
  test('frees the name; documents that used the font can still be finished', async () => {
    const own = await createJukto();
    own.registerFont('a', fontBytes('Noto Sans Bengali'), { fallback: true });
    const doc = own.createDocument();
    const { layout } = doc.drawText('ক্ষ', 0, 0, { font: 'a', size: 10, fontKey: () => 'F' });
    own.removeFont('a');
    expect(own.getFont('a')).toBeUndefined();
    expect(() => own.measure('ক', { font: 'a', size: 10 })).toThrow(expect.objectContaining({ code: 'FONT_UNKNOWN' }));
    expect((await doc.finalize())[0]?.objects.length).toBeGreaterThan(3);
    expect(() => doc.drawLayout(layout, 0, 0, { size: 10, fontKey: () => 'F' })).not.toThrow();
    // The name is free, the shaping cache does not mix the two up, and the old
    // font is no fallback any more.
    own.registerFont('a', fontBytes('Hind Siliguri'));
    const fresh = await createJukto();
    fresh.registerFont('a', fontBytes('Hind Siliguri'));
    const options = { font: 'a', size: 10 };
    expect(own.shape('ক্ষ', options).width).toBe(fresh.shape('ক্ষ', options).width);
    own.registerFont('latin', fontBytes('Inter'));
    expect(own.shape('ক', { font: 'latin', size: 10 }).missing).toEqual([0x995]);
    own.removeFont('unknown');
    own.dispose();
    fresh.dispose();
  });

  test('gives the memory back for other fonts', async () => {
    const own = await createJukto();
    const bytes = fontBytes('Noto Serif Bengali');
    for (let i = 0; i < 5; i++) {
      own.registerFont(`f${i}`, bytes);
      own.removeFont(`f${i}`);
    }
    const before = own.memoryBytes;
    for (let i = 0; i < 100; i++) {
      own.registerFont(`g${i}`, bytes);
      own.shape('ক্ষুদ্র', { font: `g${i}`, size: 10 });
      own.removeFont(`g${i}`);
    }
    expect(own.memoryBytes).toBe(before);
    own.dispose();
  });
});

describe('subsetFont', () => {
  test('gives a font file with only some glyphs, under their own IDs', async () => {
    const own = await createJukto();
    const bytes = fontBytes('Noto Sans Bengali');
    own.registerFont('bn', bytes);
    const small = await own.subsetFont('bn', [40, 41]);
    expect(small.length).toBeLessThan(bytes.length / 5);
    expect(readTrueType(small).advance(40)).toBe(readTrueType(bytes).advance(40));
    await expect(own.subsetFont('none', [1])).rejects.toMatchObject({ code: 'FONT_UNKNOWN' });
    await expect(own.subsetFont('bn', [-1])).rejects.toMatchObject({ code: 'BAD_OPTION' });
    await expect(own.subsetFont('bn', [70000])).rejects.toMatchObject({ code: 'BAD_OPTION' });
    own.registerFont(
      'locked',
      patchTable(bytes, 'OS/2', (v) => v.setUint16(8, 0x100)),
    );
    await expect(own.subsetFont('locked', [1])).rejects.toMatchObject({ code: 'FONT_EMBEDDING_RESTRICTED' });
    own.dispose();
  });
});
