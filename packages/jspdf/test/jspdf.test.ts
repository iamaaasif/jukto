import { execFileSync } from 'node:child_process';
import { createJukto, type Jukto } from '@jukto/core';
import { jsPDF, type jsPDFOptions } from 'jspdf';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { hasTool, pdfjsText, popplerText, unpack, validityProblems, withFile } from '../../../tests/support/extract.ts';
import { fontBytes } from '../../../tests/support/fonts.ts';
import { difference, inkOf, popplerImage } from '../../../tests/support/render.ts';
import { applyJukto } from '../src/index.ts';

const BN = 'Noto Sans Bengali';
const plain = new jsPDF();
plain.text('Plain', 20, 20);
// Typed as numbers, but these are the lines of each page.
const page = (doc: jsPDF) => (doc.internal.pages as unknown as string[][])[1]!.join('\n');
const plainPage = page(plain);

let jukto: Jukto;
beforeAll(async () => {
  jukto = await createJukto();
  jukto.registerFont(BN, fontBytes(BN));
  jukto.registerFont('OTF', fontBytes('Noto Sans Bengali OTF'));
  jukto.registerFont('Arabic', fontBytes('Noto Naskh Arabic'));
  jukto.registerFont('Latin', fontBytes('Noto Sans'), { fallback: true });
  await applyJukto(jsPDF, jukto);
});
afterAll(() => jukto.dispose());

const start = (options: jsPDFOptions = {}, font = BN) => {
  const doc = new jsPDF(options);
  doc.addJuktoFont(font);
  doc.setFont(font).setFontSize(16);
  return doc;
};
const bytesOf = (doc: jsPDF) => new Uint8Array(doc.output('arraybuffer'));
const origins = (doc: jsPDF) =>
  [...page(doc).matchAll(/1 0 0 1 (\S+) (\S+) Tm/g)].map((m) => [Number(m[1]), Number(m[2])] as const);

describe('text()', () => {
  test('copies back exactly, in a valid file', async () => {
    const doc = start();
    doc.text('হোসেন স্বাস্থ্য পরীক্ষা', 20, 30, { maxWidth: 170, align: 'justify' });
    doc.text(['ক্ষুদ্র উদ্যোক্তার চালান #123', 'মোট: ৳ ১,২৩৪'], 20, 60);
    doc.addPage();
    doc.setFont('helvetica').text('Plain page', 20, 20);
    const bytes = bytesOf(doc);
    const expected = 'হোসেন স্বাস্থ্য পরীক্ষা\nক্ষুদ্র উদ্যোক্তার চালান #123\nমোট: ৳ ১,২৩৪\nPlain page';
    expect(popplerText(bytes)).toBe(expected);
    expect(await pdfjsText(bytes)).toBe(expected);
    expect(validityProblems(bytes)).toBe('');
  });

  test.each<jsPDFOptions>([
    { putOnlyUsedFonts: true },
    { compress: true },
    { orientation: 'landscape', unit: 'in', format: 'letter' },
    { encryption: { userPassword: '', ownerPassword: 'owner', userPermissions: ['print', 'copy'] } },
  ])('works with %j', (options) => {
    const doc = start(options, 'OTF');
    doc.addJuktoFont(BN);
    const x = options.unit === 'in' ? 1 : 20;
    doc.text('মোট কৌতুক Total', x, x);
    doc.setFont(BN).text('চালান', x, 2 * x);
    for (const bytes of [bytesOf(doc), bytesOf(doc)]) {
      expect(popplerText(bytes)).toBe('মোট কৌতুক Total\nচালান');
      expect(validityProblems(bytes)).toBe('');
    }
  });

  test('stays valid with Jukto fonts that are never used', () => {
    const doc = start();
    doc.addJuktoFont('OTF');
    const bytes = bytesOf(doc);
    expect(validityProblems(bytes)).toBe('');
    expect(unpack(bytes)).not.toContain('undefined');
  });

  test('places lines by jsPDF rules', () => {
    const k = 72 / 25.4;
    const height = 297 * k;
    const text = 'ক\nখগঘঙ';
    const width = (line: string) => jukto.measure(line, { font: BN, size: 16 }).width;
    const at = (options: Parameters<jsPDF['text']>[3]) => {
      const doc = start();
      doc.text(text, 100, 50, options);
      return origins(doc);
    };
    const near = (actual: readonly (readonly number[])[], expected: number[][]) => {
      expect(actual).toHaveLength(expected.length);
      actual.forEach((point, i) => {
        point.forEach((n, axis) => {
          expect(n).toBeCloseTo(expected[i]![axis]!, 1);
        });
      });
    };
    const leading = 16 * 1.15;
    const y = height - 50 * k;
    near(at({}), [
      [100 * k, y],
      [100 * k, y - leading],
    ]);
    near(at({ align: 'right' }), [
      [100 * k - width('ক'), y],
      [100 * k - width('খগঘঙ'), y - leading],
    ]);
    near(at({ align: 'center' }), [
      [100 * k - width('ক') / 2, y],
      [100 * k - width('খগঘঙ') / 2, y - leading],
    ]);
    near(at({ align: 'center', maxWidth: 60 }), [
      [100 * k - width('ক') / 2, y],
      [100 * k - width('খগঘঙ') / 2, y - leading],
    ]);
    near(at({ lineHeightFactor: 2 }), [
      [100 * k, y],
      [100 * k, y - 32],
    ]);
  });

  test('accepts the older argument orders', () => {
    const content = (draw: (doc: jsPDF) => void) => {
      const doc = start();
      draw(doc);
      return page(doc);
    };
    const old = (doc: jsPDF) => doc as unknown as { text(...args: unknown[]): void };
    const centred = content((doc) => doc.text('ক খ', 50, 50, { align: 'center' }));
    expect(content((doc) => old(doc).text('ক খ', 50, 50, null, null, 'center'))).toBe(centred);
    expect(content((doc) => old(doc).text('ক খ', 50, 50, 'center'))).toBe(centred);
    const turned = content((doc) => doc.text('ক খ', 50, 50, { angle: 30 }));
    expect(content((doc) => old(doc).text('ক খ', 50, 50, 30))).toBe(turned);
    expect(content((doc) => old(doc).text(50, 50, 'ক খ'))).toBe(content((doc) => doc.text('ক খ', 50, 50)));
    expect(() => content((doc) => old(doc).text('ক', 'x', 50))).toThrow('Invalid arguments');
    expect(() => content((doc) => old(doc).text([1], 50, 50))).toThrow('Type of text');
    expect(content((doc) => doc.text('', 50, 50))).toBe(content(() => {}));
  });

  test('passes on colour, rendering mode and Jukto options', () => {
    const doc = start();
    doc.setTextColor(255, 0, 0).text('ক', 20, 20);
    doc.setTextColor(0.1, 0.2, 0.3, 0.4).text('ক', 20, 30, { renderingMode: 'stroke' });
    expect(page(doc)).toMatch(/1\.? 0\.? 0\.? rg/);
    expect(page(doc)).toMatch(/0\.10* 0\.20* 0\.30* 0\.40* k/);
    expect(page(doc)).toContain('1 Tr');
    const kerned = start({}, 'Latin');
    kerned.text('AVAVAV', 20, 20).text('AVAVAV', 20, 40, { features: { kern: false } });
    const cids = [...page(kerned).matchAll(/<([0-9A-F]{4})/g)].map((m) => m[1]);
    expect(cids[0]).not.toBe(cids.at(-1));
  });

  test('clips with rotated text, too', () => {
    const doc = start();
    doc.saveGraphicsState();
    doc.text('ক', 60, 60, { angle: 20, renderingMode: 'addToPathForClipping' });
    doc.setFillColor(0, 0, 0).rect(0, 0, 210, 297, 'F');
    doc.restoreGraphicsState();
    const ink = inkOf(popplerImage(bytesOf(doc)));
    expect(ink).toBeGreaterThan(20);
    expect(ink).toBeLessThan(2000);
  });

  test('draws Arabic from the right without R2L tricks', async () => {
    const doc = start({}, 'Arabic');
    doc.text('مرحبا بالعالم', 190, 30, { align: 'right' });
    expect(popplerText(bytesOf(doc))).toBe('مرحبا بالعالم');
  });
});

describe('measuring', () => {
  test('uses shaped widths', () => {
    const doc = start();
    const width = jukto.measure('ক্ষুদ্র', { font: BN, size: 16 }).width;
    expect(doc.getStringUnitWidth('ক্ষুদ্র')).toBeCloseTo(width / 16, 9);
    expect(doc.getTextWidth('ক্ষুদ্র')).toBeCloseTo((width * 25.4) / 72, 9);
    expect(doc.getStringUnitWidth('ক্ষুদ্র', { fontSize: 40 })).toBeCloseTo(width / 16, 9);
    const { w, h } = doc.getTextDimensions('ক্ষুদ্র');
    expect([w, h > 0]).toEqual([doc.getTextWidth('ক্ষুদ্র'), true]);
  });

  test('splits text where core wraps it', () => {
    const doc = start();
    const text = 'মেসার্স ক্ষুদ্র উদ্যোক্তা স্টোর, ৪২ মিরপুর রোড, ঢাকা\nদ্বিতীয় অনুচ্ছেদ';
    const lines: string[] = doc.splitTextToSize(text, 50);
    const expected = jukto.layout(text, { font: BN, size: 16, maxWidth: (50 * 72) / 25.4 }).lines.map((l) => l.text);
    expect(lines).toEqual(expected);
    expect(lines.length).toBeGreaterThan(2);
    expect(doc.splitTextToSize(text.split('\n') as never, 50)).toEqual(expected);
    expect(doc.splitTextToSize(text, 50, { fontSize: 32 }).length).toBeGreaterThan(lines.length);
    expect(doc.splitTextToSize('', 50)).toEqual(['']);
  });
});

describe('right-to-left paragraphs', () => {
  const text = 'اشترى العميل جهازا من شركة Samsung Galaxy بسعر جيد. ثم دفع المبلغ كاملا.';
  /** The operators of the page without the positions of the blocks. */
  const glyphs = (doc: jsPDF) => [...page(doc).matchAll(/<([0-9a-f]+)>/gi)].map((m) => m[1]);
  const starts = (doc: jsPDF) => origins(doc).map((o) => o.map((n) => Math.round(n * 100) / 100));

  test('keep their direction in every line that splitTextToSize() returns', () => {
    const whole = start({ unit: 'pt' }, 'Arabic').text(text, 220, 50, { maxWidth: 170, align: 'right' });
    const split = start({ unit: 'pt' }, 'Arabic');
    const lines = split.splitTextToSize(text, 170) as string[];
    expect(lines.some((line) => /^[A-Z]/.test(line))).toBe(true);
    split.text(lines, 220, 50, { align: 'right' });
    expect(glyphs(split)).toEqual(glyphs(whole));
    expect(starts(split)).toEqual(starts(whole));

    // One line at a time, as tables do.
    const single = start({ unit: 'pt' }, 'Arabic');
    single.splitTextToSize(text, 170);
    for (const [i, line] of lines.entries()) single.text(line, 220, 50 + i * 16 * 1.15, { align: 'right' });
    expect(glyphs(single)).toEqual(glyphs(whole));
    expect(starts(single)).toEqual(starts(whole));
  });

  test('and an explicit direction is stronger', () => {
    const doc = start({ unit: 'pt' }, 'Arabic');
    const lines = doc.splitTextToSize(text, 170) as string[];
    const line = lines.find((l) => /^[A-Z]/.test(l)) as string;
    doc.text(line, 20, 50, { direction: 'ltr' });
    const other = start({ unit: 'pt' }, 'Arabic').text(line, 20, 50);
    expect(glyphs(doc)).toEqual(glyphs(other));
  });
});

// Encrypted bytes can be anything. A reader takes a carriage return in a string
// for a line feed, so it has to be written as \r. The file ID changes the bytes.
test('strings of the fonts can be decrypted whatever the file ID is', () => {
  let escaped = 0;
  for (let id = 0; id < 100; id++) {
    const doc = start({ encryption: { userPassword: '', ownerPassword: 'x', userPermissions: ['print'] } });
    doc.setFileId(id.toString(16).padStart(32, '0'));
    doc.text('ক্ষুদ্র', 20, 20);
    const file = Buffer.from(bytesOf(doc)).toString('latin1');
    const [strings] = file.slice(file.indexOf('/CIDSystemInfo')).split('/Supplement');
    expect(strings, `file ID ${id}`).not.toContain('\r');
    if (strings!.includes('\\r')) escaped++;
  }
  expect(escaped).toBeGreaterThan(0);
});

test('strings of the fonts are encrypted like the rest', async () => {
  const doc = start({ encryption: { userPassword: '', ownerPassword: 'x', userPermissions: ['print'] } });
  doc.text('ক্ষুদ্র', 20, 20);
  if (!hasTool('qpdf')) return;
  const text = withFile(bytesOf(doc), (path) =>
    execFileSync('qpdf', ['--decrypt', '--object-streams=disable', path, '-'], { encoding: 'latin1' }),
  );
  expect(text).toContain('/Registry (Adobe)');
  expect(text).toContain('/Ordering (Identity)');
});

describe('other fonts', () => {
  test('are written exactly as without Jukto', () => {
    const doc = new jsPDF();
    doc.text('Plain', 20, 20);
    expect(page(doc)).toBe(plainPage);
    expect(doc.getTextWidth('Plain')).toBe(plain.getTextWidth('Plain'));
    expect(doc.splitTextToSize('a b c d e f', 5)).toEqual(plain.splitTextToSize('a b c d e f', 5));
  });
});

describe('looks like jsPDF drawing the same font itself', () => {
  const FILE = 'NotoSans.ttf';
  const text = 'mono nice zone'; // no kerning pairs: jsPDF does not kern
  type Draw = (doc: jsPDF) => void;
  // Every document has a Matrix class of its own and ignores the others'.
  const matrix = (doc: jsPDF, ...n: number[]) =>
    new (doc as unknown as { Matrix: new (...n: number[]) => never }).Matrix(...n);
  const cases: Record<string, Draw> = {
    left: (d) => d.text(text, 60, 60),
    'two lines': (d) => d.text([text, 'some'], 60, 60),
    right: (d) => d.text(text, 120, 60, { align: 'right' }),
    'centred lines': (d) => d.text([text, 'some'], 90, 60, { align: 'center' }),
    'wrapped and justified': (d) => d.text(`${text} ${text} ${text}`, 30, 60, { align: 'justify', maxWidth: 70 }),
    'wrapped before, then justified': (d) =>
      d.text(d.splitTextToSize(`${text} ${text} ${text}`, 70), 30, 60, { align: 'justify', maxWidth: 70 }),
    top: (d) => d.text(text, 60, 60, { baseline: 'top' }),
    middle: (d) => d.text(text, 60, 60, { baseline: 'middle' }),
    bottom: (d) => d.text(text, 60, 60, { baseline: 'bottom', lineHeightFactor: 1.5 }),
    angle: (d) => d.text(text, 60, 60, { angle: 40 }),
    'angle the other way': (d) => d.text(text, 60, 60, { angle: 40, rotationDirection: 0 }),
    'angle, right': (d) => d.text(text, 120, 60, { angle: 40, align: 'right' }),
    stretched: (d) => d.text(text, 60, 60, { horizontalScale: 1.5 }),
    spaced: (d) => d.text(text, 60, 60, { charSpace: 0.7 }),
    outlined: (d) => d.text(text, 60, 60, { renderingMode: 'stroke' }),
    advanced: (d) => d.advancedAPI((a) => a.text(text, 60, 60)),
    'advanced with a matrix': (d) =>
      d.advancedAPI((a) => a.text(text, 60, 60, { angle: matrix(a, 1, 0.3, 0, 1, 5, 5) })),
    'advanced with an angle': (d) => d.advancedAPI((a) => a.text(text, 60, 60, { angle: 25 })),
    'form object': (d) =>
      d.advancedAPI((a) => {
        a.beginFormObject(0, 0, 200, 200, matrix(a, 1, 0, 0, 1, 0, 0));
        a.text(text, 20, 20);
        a.endFormObject('stamp');
        a.doFormObject('stamp', matrix(a, 1, 0, 0, 1, 30, 40));
      }),
  };
  test.each(Object.entries(cases))('%s', (_name, draw) => {
    const own = new jsPDF();
    own.addFileToVFS(FILE, Buffer.from(fontBytes('Noto Sans')).toString('base64'));
    own.addFont(FILE, 'Own', 'normal');
    own.setFont('Own').setFontSize(24);
    draw(own);
    const ours = start({}, 'Latin');
    ours.setFontSize(24);
    draw(ours);
    const [a, b] = [popplerImage(bytesOf(own)), popplerImage(bytesOf(ours))];
    expect(inkOf(a)).toBeGreaterThan(300);
    expect(difference(a, b)).toBeLessThan(0.05);
  });
});

describe('fonts', () => {
  test('can have styles and fallbacks', () => {
    const doc = new jsPDF();
    doc.addJuktoFont([BN, 'Arabic'], 'Body').addJuktoFont('OTF', 'Body', 'bold');
    expect(doc.getFontList().Body).toEqual(['normal', 'bold']);
    doc.setFont('Body').text('চালান مرحبا', 20, 20);
    doc.setFont('Body', 'bold').text('মোট', 20, 40);
    const out = unpack(bytesOf(doc));
    for (const name of ['NotoSansBengali-Regular', 'NotoNaskhArabic-Regular']) expect(out).toContain(`+${name}`);
    expect(out).toContain('/FontFile3');
  });

  test('must be registered with Jukto first', () => {
    expect(() => new jsPDF().addJuktoFont('none')).toThrow(expect.objectContaining({ code: 'FONT_UNKNOWN' }));
  });
});

describe('failures', () => {
  test('without the subset binary, whole fonts are embedded', async () => {
    const warnings: string[] = [];
    const early = await createJukto({ onWarning: (m) => warnings.push(m) });
    early.registerFont(BN, fontBytes(BN));
    const ready = applyJukto(jsPDF, early);
    const doc = start();
    doc.text('চালান', 20, 20);
    const bytes = bytesOf(doc);
    expect(popplerText(bytes)).toBe('চালান');
    expect(warnings).toHaveLength(1);
    await ready;
    expect(bytesOf(doc).length).toBeLessThan(bytes.length / 2);
    early.dispose();
    // jsPDF only logs what its event handlers throw; this must reach the caller.
    expect(() => bytesOf(doc)).toThrow(expect.objectContaining({ code: 'DISPOSED' }));
    await applyJukto(jsPDF, jukto);
  });
});
