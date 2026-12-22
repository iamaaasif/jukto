import * as fork from '@cantoo/pdf-lib';
import { createJukto, type Jukto } from '@jukto/core';
import * as original from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { pdfjsText, popplerText, unpack, validityProblems } from '../../../tests/support/extract.ts';
import { fontBytes } from '../../../tests/support/fonts.ts';
import { attach } from '../src/index.ts';

let jukto: Jukto;
beforeAll(async () => {
  jukto = await createJukto();
  jukto.registerFont('bn', fontBytes('Noto Sans Bengali'));
  jukto.registerFont('otf', fontBytes('Noto Sans Bengali OTF'));
  jukto.registerFont('latin', fontBytes('Noto Sans'), { fallback: true });
});
afterAll(() => jukto.dispose());

// Both forks have the same API, so the tests are typed against one of them.
const forks: [string, typeof original][] = [
  ['pdf-lib', original],
  ['@cantoo/pdf-lib', fork as unknown as typeof original],
];

describe.each(forks)('%s', (name, lib) => {
  const { PDFDocument, rgb, grayscale, cmyk, degrees, radians } = lib;
  const start = async () => {
    const pdf = await PDFDocument.create();
    const jk = attach(pdf, jukto);
    return { pdf, jk, page: pdf.addPage([400, 300]) };
  };
  const bn = { font: 'bn', size: 16 } as const;

  test('draws text that copies back exactly, in a valid file', async () => {
    const { pdf, jk, page } = await start();
    const text = 'ক্ষুদ্র উদ্যোক্তার চালান #123\nহোসেন স্বাস্থ্য পরীক্ষা';
    const result = jk.drawText(page, text, { ...bn, x: 30, y: 250 });
    expect(result.box).toMatchObject({ x: 30 });
    expect(result.layout.lines).toHaveLength(2);
    expect(result.missing).toEqual([]);
    const second = pdf.addPage([400, 300]);
    jk.drawText(second, 'মোট: ৳ ১,২৩৪', { font: ['otf', 'latin'], size: 16, x: 30, y: 250 });
    const bytes = await jk.save();
    expect(popplerText(bytes)).toBe(`${text}\nমোট: ৳ ১,২৩৪`);
    expect(await pdfjsText(bytes)).toBe(`${text}\nমোট: ৳ ১,২৩৪`);
    expect(validityProblems(bytes)).toBe('');
  });

  test('needs no special save: pdf.save() writes the fonts too', async () => {
    const { pdf, jk, page } = await start();
    jk.drawText(page, 'বাংলাদেশ', { ...bn, x: 30, y: 250 });
    expect(popplerText(await pdf.save())).toBe('বাংলাদেশ');
    jk.drawText(page, 'চালান', { ...bn, x: 30, y: 200 });
    expect(popplerText(await pdf.save({ useObjectStreams: false }))).toBe('বাংলাদেশ\nচালান');
    const [one, two] = await Promise.all([pdf.save(), jk.save()]);
    expect(popplerText(one)).toBe(popplerText(two));
  });

  test('can try again after a save that failed', async () => {
    const broken = await createJukto({ subsetWasm: new Uint8Array(4) });
    broken.registerFont('bn', fontBytes('Noto Sans Bengali'));
    const pdf = await PDFDocument.create();
    const jk = attach(pdf, broken);
    jk.drawText(pdf.addPage(), 'ক', { ...bn, x: 0, y: 0 });
    await expect(jk.save()).rejects.toMatchObject({ code: 'WASM_LOAD' });
    await expect(jk.save()).rejects.toMatchObject({ code: 'WASM_LOAD' });
    broken.dispose();
  });

  test('keeps the drawing order between Jukto and pdf-lib', async () => {
    const { pdf, jk, page } = await start();
    page.pushOperators(lib.setLineWidth(71));
    jk.drawText(page, 'ক', { ...bn, x: 30, y: 250 });
    page.pushOperators(lib.setLineWidth(72));
    const content = unpack(await pdf.save());
    const order = [content.indexOf('71 w'), content.indexOf(' Tm'), content.indexOf('72 w')];
    expect(order.every((at) => at > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  test('writes colours, opacity and rotation, and leaves the state as it was', async () => {
    const { pdf, jk, page } = await start();
    const at = { ...bn, x: 30, y: 250 };
    jk.drawText(page, 'ক', at);
    jk.drawText(page, 'ক', { ...at, color: rgb(1, 0.5, 0) });
    jk.drawText(page, 'ক', { ...at, color: grayscale(0.25) });
    jk.drawText(page, 'ক', { ...at, color: cmyk(0, 1, 0.5, 0.1), opacity: 0.4 });
    jk.drawText(page, 'ক', { ...at, opacity: 0.4 });
    jk.drawText(page, 'ক', { ...at, rotate: degrees(90) });
    jk.drawText(page, 'ক', { ...at, rotate: radians(Math.PI) });
    const content = unpack(await pdf.save());
    for (const color of ['0 0 0 rg', '1 0.5 0 rg', '0.25 g', '0 1 0.5 0.1 k'])
      expect(content).toContain(`\n${color}\n`);
    expect(content).toContain('\n0 1 -1 0 30 250 cm\n');
    expect(content).toContain('\n-1 0 0 -1 30 250 cm\n');
    expect(content.match(/\/ca 0.4/g)).toHaveLength(1);
    expect(content.match(/ gs\n/g)).toHaveLength(2);
    const stream = content.slice(content.indexOf('0 0 0 rg') - 10);
    expect(stream.match(/^q$/gm)?.length).toBe(stream.match(/^Q$/gm)?.length);
  });

  test('follows pdf-lib: the position defaults to the page position and lineHeight is in points', async () => {
    const { pdf, jk, page } = await start();
    page.moveTo(44, 222);
    const { layout } = jk.drawText(page, 'ক\nখ', { ...bn, lineHeight: 30 });
    expect(unpack(await pdf.save())).toContain('1 0 0 1 44 222 Tm');
    expect(layout.lineHeight).toBe(30);
    expect(jk.layoutText('ক\nখ', { ...bn, lineHeight: 30 }).lines[1]?.y).toBe(-30);
    expect(jk.measureText('ক', { ...bn, lineHeight: 30 }).lineHeight).toBe(30);
    expect(jk.measureText('ক', bn).width).toBe(jukto.measure('ক', bn).width);
  });

  test('draws on pages that already have Jukto fonts, loaded or copied', async () => {
    const template = await start();
    template.jk.drawText(template.page, 'পুরাতন চালান', { ...bn, x: 30, y: 250 });
    const templateBytes = await template.jk.save();

    const loaded = await PDFDocument.load(templateBytes);
    const jk = attach(loaded, jukto);
    jk.drawText(loaded.getPage(0), 'নতুন ক্রেতা', { ...bn, x: 30, y: 200 });
    expect(popplerText(await jk.save())).toBe('পুরাতন চালান\nনতুন ক্রেতা');

    const target = await start();
    target.jk.drawText(target.page, 'প্রথম পাতা', { ...bn, x: 30, y: 250 });
    // Unsaved on purpose: copying has to write the fonts first.
    const source = await start();
    source.jk.drawText(source.page, 'উৎস', { ...bn, x: 30, y: 250 });
    const [copied] = await target.pdf.copyPages(source.pdf, [0]);
    target.pdf.addPage(copied);
    target.jk.drawText(copied!, 'যোগ', { ...bn, x: 30, y: 200 });
    const bytes = await target.jk.save();
    expect(popplerText(bytes)).toBe('প্রথম পাতা\nউৎস\nযোগ');
    expect(validityProblems(bytes)).toBe('');
  });

  test('works twice on one document', async () => {
    const { pdf, jk, page } = await start();
    jk.drawText(page, 'এক', { ...bn, x: 30, y: 250 });
    attach(pdf, jukto).drawText(page, 'দুই', { ...bn, x: 30, y: 200 });
    expect(popplerText(await pdf.save())).toBe('এক\nদুই');
  });

  test('refuses pages of another document and bad options', async () => {
    const { jk, page } = await start();
    const other = (await PDFDocument.create()).addPage();
    expect(() => jk.drawText(other, 'ক', bn)).toThrow(expect.objectContaining({ code: 'BAD_OPTION' }));
    expect(() => jk.drawText(page, 'ক', { ...bn, opacity: 1.5 })).toThrow(
      expect.objectContaining({ code: 'BAD_OPTION' }),
    );
    expect(() => jk.drawText(page, 'ক', { ...bn, font: 'none' })).toThrow(
      expect.objectContaining({ code: 'FONT_UNKNOWN' }),
    );
  });

  test('adds nothing to a document it did not draw on', async () => {
    const { pdf } = await start();
    expect(unpack(await pdf.save())).not.toContain('/Font <<\n    /J');
  });

  // Only the fork can do these.
  if (name === '@cantoo/pdf-lib') {
    test('works with encryption and incremental saves', async () => {
      const { PDFDocument: Doc } = fork;
      const pdf = await Doc.create();
      const jk = attach(pdf, jukto);
      jk.drawText(pdf.addPage([400, 300]), 'গোপন চালান', { ...bn, x: 30, y: 250 });
      pdf.encrypt({ userPassword: '', ownerPassword: 'owner' });
      const locked = await jk.save();
      expect(popplerText(locked)).toBe('গোপন চালান');
      expect(validityProblems(locked)).toBe('');

      const base = await start();
      base.jk.drawText(base.page, 'প্রথম', { ...bn, x: 30, y: 250 });
      const first = await base.jk.save();
      const loaded = await Doc.load(first, { forIncrementalUpdate: true });
      const jk2 = attach(loaded, jukto);
      jk2.drawText(loaded.getPage(0), 'দ্বিতীয়', { ...bn, x: 30, y: 200 });
      const both = await loaded.save();
      expect(Buffer.from(both.subarray(0, first.length)).equals(Buffer.from(first))).toBe(true);
      expect(popplerText(both)).toBe('প্রথম\nদ্বিতীয়');
    });
  }
});
