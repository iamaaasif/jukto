import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { pdfjsText, popplerText } from '../../../../tests/support/extract.ts';
import { type FontName, fontBytes } from '../../../../tests/support/fonts.ts';
import { rawPdf } from '../../../../tests/support/raw-pdf.ts';
import { createJukto, type FontHandle, type Jukto, type LayoutOptions } from '../../src/index.ts';
import { patchTable, toCollection } from '../sfnt-tools.ts';

let jukto: Jukto;
const NAMES: FontName[] = [
  'Noto Sans Bengali',
  'Noto Sans Bengali OTF',
  'Noto Naskh Arabic',
  'Noto Sans',
  'Noto Sans KR',
  'Inter',
  'Noto Sans Thai',
];
beforeAll(async () => {
  jukto = await createJukto();
  for (const name of NAMES) jukto.registerFont(name, fontBytes(name));
});
afterAll(() => jukto.dispose());

const fontKey = (f: FontHandle) => `J${NAMES.indexOf(f.name as FontName) + 1}`;
const draw = (text: string, opts: Partial<LayoutOptions> = {}, docOptions = {}) => {
  const doc = jukto.createDocument(docOptions);
  const result = doc.drawText(text, 20, 160, { font: 'Noto Sans Bengali', size: 22, fontKey, ...opts });
  return { doc, result };
};

describe('drawText', () => {
  test('reports the box, the font resources used and missing characters', () => {
    const { result } = draw('ক্ষ☃');
    expect(result.box.x).toBe(20);
    expect(result.box.width).toBeCloseTo(result.layout.width, 9);
    expect(result.box.y).toBeCloseTo(160 + result.layout.descent, 6);
    expect(result.box.height).toBeCloseTo(result.layout.height, 6);
    expect(result.fonts.map((f) => f.key)).toEqual(['J1']);
    expect(result.missing).toEqual([0x2603]);
  });

  test('writes one span per line at the right baselines', () => {
    const { result } = draw('ক\nখ', { lineHeight: 2 });
    expect(result.operators.match(/1 0 0 1 \S+ \S+ Tm/g)).toEqual(['1 0 0 1 20 160 Tm', '1 0 0 1 20 116 Tm']);
  });

  test('lets every draw name its fonts anew, for pages where a name is taken', async () => {
    const doc = jukto.createDocument();
    const options = { font: 'Noto Sans Bengali', size: 10 };
    const a = doc.drawText('ক', 20, 50, { ...options, fontKey: () => 'A' });
    const b = doc.drawText('ক', 20, 20, { ...options, fontKey: () => 'B' });
    expect(a.operators).toContain('/A 10 Tf');
    expect(b.operators).toContain('/B 10 Tf');
    expect(a.fonts[0]!.root).toBe(b.fonts[0]!.root);
    expect(await doc.finalize()).toHaveLength(1);
    expect(popplerText(await rawPdf(doc, [a, b], [100, 100]))).toBe('ক\nক');
  });

  test('rejects names that are no PDF names or that two fonts share', () => {
    const doc = jukto.createDocument();
    const options = { font: ['Noto Sans Bengali', 'Noto Sans'], size: 10 };
    for (const key of ['', 'a b', '/x', 'ক']) {
      expect(() => doc.drawText('ক', 0, 0, { ...options, fontKey: () => key })).toThrow(/resource name/);
    }
    expect(() => doc.drawText('ক a', 0, 0, { ...options, fontKey: () => 'F' })).toThrow(/both/);
  });

  test('rejects positions that are not numbers', () => {
    const doc = jukto.createDocument();
    expect(() => doc.drawText('ক', Number.NaN, 0, { font: 'Noto Sans Bengali', size: 10, fontKey })).toThrow(
      expect.objectContaining({ code: 'BAD_OPTION' }),
    );
  });
});

describe('finalize', () => {
  test('describes a TrueType font', async () => {
    const { doc } = draw('ক্ষুদ্র');
    const [resource, ...rest] = await doc.finalize();
    expect(rest).toEqual([]);
    const byId = Object.fromEntries(resource!.objects.map((o) => [o.id, o]));
    const type0 = byId[resource!.root]!;
    expect(type0.dict).toMatchObject({ Subtype: 'Type0', Encoding: 'Identity-H' });
    expect(type0.dict.BaseFont).toMatch(/^[A-Z]{6}\+NotoSansBengali-Regular$/);
    const kinds = resource!.objects.map((o) => o.dict.Subtype ?? o.dict.Type);
    expect(kinds).toContain('CIDFontType2');
    expect(resource!.objects.find((o) => o.dict.Type === 'FontDescriptor')?.dict).toHaveProperty('FontFile2');
    // Objects come before the ones that refer to them, so hosts can create them in order.
    const seen = new Set<string>();
    for (const o of resource!.objects) {
      for (const ref of JSON.stringify(o.dict).matchAll(/"ref":"([^"]+)"/g)) expect(seen).toContain(ref[1]);
      seen.add(o.id);
    }
  });

  test('describes a CFF font without a CIDToGIDMap and shares its file between resources', async () => {
    const { doc, result } = draw('মো কো ক', { font: 'Noto Sans Bengali OTF' });
    const resources = await doc.finalize();
    expect(resources.length).toBeGreaterThan(1);
    expect(result.fonts.map((f) => f.root).sort()).toEqual(resources.map((r) => r.root).sort());
    expect(result.fonts.map((f) => f.key).sort()).toEqual(resources.map((_, i) => (i ? `J2_${i}` : 'J2')));
    const files = new Set(resources.flatMap((r) => r.objects.filter((o) => o.id.endsWith(':file')).map((o) => o.id)));
    expect(files.size).toBe(1);
    // The bare CFF table. Viewers built on FreeType (poppler, PDFium) take the
    // CIDs of a CID-keyed font for glyph IDs when it comes in an OpenType file.
    const file = resources[0]!.objects.find((o) => o.id.endsWith(':file'))!;
    expect(file.dict).toEqual({ Subtype: 'CIDFontType0C' });
    expect([...file.stream!.subarray(0, 2)]).toEqual([1, 0]);
    const cid = resources[0]!.objects.find((o) => o.dict.Subtype === 'CIDFontType0');
    expect(cid?.dict).not.toHaveProperty('CIDToGIDMap');
  });

  test('gives identical output for identical input', async () => {
    const run = async () => {
      const { doc, result } = draw('হোসেন স্বাস্থ্য পরীক্ষা');
      return rawPdf(doc, result, [420, 200]);
    };
    expect(await run()).toEqual(await run());
  });

  test('can be called again after drawing more', async () => {
    const { doc } = draw('ক');
    const before = (await doc.finalize())[0]!.objects.find((o) => o.id.endsWith(':file'))!.stream!.length;
    doc.drawText('খগঘ', 20, 100, { font: 'Noto Sans Bengali', size: 22, fontKey });
    const after = (await doc.finalize())[0]!.objects.find((o) => o.id.endsWith(':file'))!.stream!.length;
    expect(after).toBeGreaterThan(before);
  });

  test('embeds the whole font with subset: false, or when the licence forbids subsetting', async () => {
    const whole = fontBytes('Noto Sans Bengali');
    const { doc } = draw('ক', {}, { subset: false });
    const [resource] = await doc.finalize();
    expect(resource!.objects.find((o) => o.id.endsWith(':file'))!.stream).toEqual(whole);
    expect(resource!.objects.at(-1)!.dict.BaseFont).toBe('NotoSansBengali-Regular');

    const locked = await createJukto();
    const bytes = patchTable(fontBytes('Noto Sans Thai'), 'OS/2', (v) => v.setUint16(8, 0x100));
    locked.registerFont('locked', bytes);
    const lockedDoc = locked.createDocument();
    lockedDoc.drawText('ก', 0, 0, { font: 'locked', size: 10, fontKey: () => 'F' });
    expect((await lockedDoc.finalize())[0]!.objects.find((o) => o.id.endsWith(':file'))!.stream).toEqual(bytes);
    locked.dispose();
  });

  test('embeds all of a CFF table without subsetting', async () => {
    const { doc } = draw('ক', { font: 'Noto Sans Bengali OTF' }, { subset: false });
    const file = (await doc.finalize())[0]!.objects.find((o) => o.id.endsWith(':file'))!.stream!;
    patchTable(fontBytes('Noto Sans Bengali OTF'), 'CFF ', (v) => {
      expect(file).toEqual(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    });
  });

  test('returns nothing when nothing was drawn', async () => {
    expect(await jukto.createDocument().finalize()).toEqual([]);
  });

  test('accepts an inline or missing subset binary with clear results', async () => {
    const inline = await createJukto({ subsetWasm: 'inline' });
    inline.registerFont('bn', fontBytes('Noto Sans Bengali'));
    const doc = inline.createDocument();
    doc.drawText('ক', 0, 0, { font: 'bn', size: 10, fontKey: () => 'F' });
    expect(await doc.finalize()).toHaveLength(1);
    inline.dispose();
    const broken = await createJukto({ subsetWasm: new Uint8Array(4) });
    broken.registerFont('bn', fontBytes('Noto Sans Bengali'));
    const bad = broken.createDocument();
    bad.drawText('ক', 0, 0, { font: 'bn', size: 10, fontKey: () => 'F' });
    await expect(bad.finalize()).rejects.toMatchObject({ code: 'WASM_LOAD' });
    broken.dispose();
  });
});

describe('finalizeSync', () => {
  test('gives what finalize() gives once the subsetter is loaded', async () => {
    const own = await createJukto();
    own.registerFont('bn', fontBytes('Noto Sans Bengali'));
    await own.preload();
    const doc = own.createDocument();
    doc.drawText('ক্ষুদ্র', 0, 0, { font: 'bn', size: 10, fontKey: () => 'F' });
    expect(doc.finalizeSync()).toEqual(await doc.finalize());
    own.dispose();
  });

  test('embeds whole fonts before that, says so once, and still copies right', async () => {
    const warnings: string[] = [];
    const own = await createJukto({ onWarning: (m) => warnings.push(m) });
    own.registerFont('bn', fontBytes('Noto Sans Bengali'));
    own.registerFont('la', fontBytes('Noto Sans'));
    const doc = own.createDocument();
    const result = doc.drawText('ক্ষুদ্র a', 20, 20, { font: ['bn', 'la'], size: 20, fontKey: (f) => f.name });
    const resources = doc.finalizeSync();
    doc.finalizeSync();
    expect(warnings).toEqual([expect.stringMatching(/preload\(\)/)]);
    expect(resources[0]!.objects.at(-1)!.dict.BaseFont).toBe('NotoSansBengali-Regular');
    expect(popplerText(await rawPdf(doc, result, [200, 100]))).toBe('ক্ষুদ্র a');
    const plain = own.createDocument({ subset: false });
    plain.drawText('ক', 20, 20, { font: 'bn', size: 20, fontKey: () => 'F' });
    plain.finalizeSync();
    expect(warnings).toHaveLength(1);
    own.dispose();
  });

  test('preload() reports a missing binary and can be tried again', async () => {
    const own = await createJukto({ subsetWasm: new Uint8Array(4) });
    await expect(own.preload()).rejects.toMatchObject({ code: 'WASM_LOAD' });
    await expect(own.preload()).rejects.toMatchObject({ code: 'WASM_LOAD' });
    own.dispose();
    await expect(own.preload()).rejects.toMatchObject({ code: 'DISPOSED' });
  });
});

describe('text extraction from a bare PDF', () => {
  const SPIKE = ['বাংলাদেশ', 'ক্ষুদ্র উদ্যোক্তার চালান', 'হোসেন স্বাস্থ্য পরীক্ষা', 'মোট: ৳ ১,২৩৪'];
  const cases: [string, FontName | FontName[], string[]][] = [
    ['the spike lines', 'Noto Sans Bengali', SPIKE],
    ['the spike lines in a CFF font', ['Noto Sans Bengali OTF', 'Noto Sans'], SPIKE],
    ['joiners and rare forms', 'Noto Sans Bengali', ['র‍্যাম র্ক ক্র ক্য উৎসব চাঁদ', 'কৌতুক হোটেল সৌরভ']],
    ['Latin with kerning', 'Noto Sans', ['AVATAR office flow Total: $1,234.50']],
    ['a CID-keyed font', 'Noto Sans KR', ['한국어 영수증 합계']],
    ['a variable font', 'Inter', ['Invoice AV 0123']],
    ['Thai', 'Noto Sans Thai', ['ใบเสร็จรับเงิน น้ำ กำลัง']],
    ['Arabic', 'Noto Naskh Arabic', ['مرحبا بالعالم', 'فاتورة ضريبية السلام']],
  ];
  for (const [label, font, lines] of cases) {
    test(`${label} copy back exactly in poppler and pdf.js`, async () => {
      const { doc, result } = draw(lines.join('\n'), { font });
      const pdf = await rawPdf(doc, result, [420, 200]);
      const expected = lines.join('\n');
      expect(popplerText(pdf)).toBe(expected);
      expect(await pdfjsText(pdf)).toBe(expected);
    });
  }
  test('a collection face draws and copies', async () => {
    const own = await createJukto();
    own.registerFont('ttc', toCollection([fontBytes('Noto Sans Thai'), fontBytes('Noto Sans Bengali')]), { index: 1 });
    for (const subset of [true, false]) {
      const doc = own.createDocument({ subset });
      const result = doc.drawText('ক্ষুদ্র', 20, 20, { font: 'ttc', size: 20, fontKey: () => 'F' });
      expect(await pdfjsText(await rawPdf(doc, result, [200, 100]))).toBe('ক্ষুদ্র');
    }
    own.dispose();
  });
});

test('the font descriptor says whether a font is italic or has a fixed pitch', async () => {
  const flags = async (angle: number, fixed: number): Promise<unknown[]> => {
    const own = await createJukto();
    const bytes = patchTable(fontBytes('Noto Sans Thai'), 'post', (view) => {
      view.setInt32(4, angle * 65536);
      view.setUint32(12, fixed);
    });
    const doc = own.createDocument();
    doc.drawText('ก', 0, 0, { font: own.registerFont('Thai', bytes).name, size: 10, fontKey: () => 'T' });
    const [font] = await doc.finalize();
    const dict = font!.objects.find(({ id }) => id.endsWith(':descriptor'))!.dict;
    own.dispose();
    return [dict.Flags, dict.ItalicAngle];
  };
  expect(await flags(0, 0)).toEqual([4, 0]);
  expect(await flags(-12.5, 0)).toEqual([4 | 64, -12.5]);
  expect(await flags(0, 1)).toEqual([4 | 1, 0]);
});

test('says which font is damaged when its outlines cannot be read', async () => {
  const own = await createJukto();
  // The outlines are said to start right before the end of the file.
  const bytes = fontBytes('Noto Sans Bengali').slice();
  const directory = new DataView(bytes.buffer);
  for (let at = 12; at < 12 + directory.getUint16(4) * 16; at += 16) {
    const tag = String.fromCharCode(...bytes.subarray(at, at + 4));
    if (tag === 'glyf') directory.setUint32(at + 8, bytes.length - 8);
  }
  own.registerFont('Cut short', bytes);
  const doc = own.createDocument({ subset: false });
  doc.drawText('ক্ষুদ্র', 0, 0, { font: 'Cut short', size: 10, fontKey: () => 'F' });
  await expect(doc.finalize()).rejects.toThrow(
    expect.objectContaining({ code: 'FONT_INVALID', message: expect.stringContaining('"Cut short"') }),
  );
  own.dispose();
});

test('does not fill the memory for outlines that are not there', async () => {
  const own = await createJukto();
  // The last outline is said to end at 64 MB; the table has 160 KB.
  const bytes = patchTable(fontBytes('Noto Sans Bengali'), 'loca', (loca) => {
    loca.setUint32(loca.byteLength - 4, 0x4000000);
  });
  own.registerFont('Endless', bytes);
  const doc = own.createDocument({ subset: false });
  doc.drawText('ক্ষুদ্র', 0, 0, { font: 'Endless', size: 10, fontKey: () => 'F' });
  await expect(doc.finalize()).rejects.toThrow(
    expect.objectContaining({ code: 'FONT_INVALID', message: expect.stringContaining('"Endless"') }),
  );
  own.dispose();
});

test('warns once about every character that shows as an empty box', async () => {
  const warnings: string[] = [];
  const own = await createJukto({ onWarning: (message) => warnings.push(message) });
  own.registerFont('Bangla', fontBytes('Noto Sans Bengali'));
  const options = { font: 'Bangla', size: 10, fontKey: () => 'F' };
  const doc = own.createDocument();
  doc.drawText('গ্রেড: A+', 0, 0, options);
  doc.drawText('A, আবার A', 0, 0, options);
  expect(warnings).toEqual([
    '"A" (U+0041) shows as an empty box: neither the chosen font nor a fallback has it. ' +
      'Register a font that does with { fallback: true }.',
  ]);
  own.registerFont('Latin', fontBytes('Noto Sans'), { fallback: true });
  own.createDocument().drawText('B', 0, 0, options);
  // Text that is only measured is not reported, and odd input cannot flood the log.
  own.measure('Ω', options);
  for (let i = 0; i < 300; i++) doc.drawText(String.fromCodePoint(0x4e00 + i), 0, 0, options);
  expect(warnings).toHaveLength(101);
  expect(warnings.at(-1)).toContain('no further');
  own.dispose();
});
