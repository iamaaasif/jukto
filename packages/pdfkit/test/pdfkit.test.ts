import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJukto, type Jukto } from '@jukto/core';
import PDFDocument from 'pdfkit';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { pdfjsText, popplerText, unpack, validityProblems } from '../../../tests/support/extract.ts';
import { fontBytes } from '../../../tests/support/fonts.ts';
import { difference, inkOf, popplerImage } from '../../../tests/support/render.ts';
import { toCollection } from '../../core/test/sfnt-tools.ts';
import { applyJukto } from '../src/index.ts';

type Doc = PDFKit.PDFDocument;
type DocOptions = PDFKit.PDFDocumentOptions;
const BN = 'Noto Sans Bengali';
const buffer = (name: Parameters<typeof fontBytes>[0]) => Buffer.from(fontBytes(name));

const make = (draw: (doc: Doc) => void, options: DocOptions = {}): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, ...options });
    const parts: Buffer[] = [];
    doc.on('data', (part: Buffer) => parts.push(part));
    doc.on('end', () => resolve(new Uint8Array(Buffer.concat(parts))));
    doc.on('error', reject);
    try {
      draw(doc);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });

/** The same page drawn by PDFKit alone. */
const drawings: Record<string, (doc: Doc) => void> = {
  plain: (d) => d.text('mono nice zone', 80, 100),
  wrapped: (d) => d.text('some more nice zones on nine moon rooms, no noise', 80, 100, { width: 160 }),
  right: (d) => d.text('some more nice zones on nine moon rooms', 80, 100, { width: 160, align: 'right' }),
  centred: (d) => d.text('some more nice zones on nine moon rooms', 80, 100, { width: 160, align: 'center' }),
  justified: (d) =>
    d.text('some more nice zones on nine moon rooms in rows', 80, 100, { width: 160, align: 'justify' }),
  'line gap and paragraphs': (d) =>
    d.text('some more\nnice zones', 80, 100, { width: 200, lineGap: 9, paragraphGap: 20 }),
  'columns and indent': (d) =>
    d.text('some more nice zones on nine moon rooms in rows '.repeat(4), 80, 100, {
      width: 400,
      columns: 2,
      height: 120,
      indent: 20,
    }),
  ellipsis: (d) =>
    d.text('some more nice zones on nine moon rooms', 80, 100, { width: 160, height: 20, ellipsis: '...' }),
  continued: (d) => {
    d.text('some more ', 80, 100, { width: 160, continued: true })
      .fillColor('red')
      .text('nice zones on nine moon rooms');
  },
  'spaced letters and words': (d) => d.text('mono nice zone', 80, 100, { characterSpacing: 2, wordSpacing: 6 }),
  stretched: (d) => d.text('mono nice zone', 80, 100, { horizontalScaling: 150 } as object),
  outlined: (d) => d.lineWidth(0.5).text('mono nice zone', 80, 100, { stroke: true, fill: false }),
  decorated: (d) =>
    d.text('mono nice zone', 80, 100, { underline: true, strike: true, oblique: true, link: 'https://example.com' }),
  'on the baseline': (d) => d.text('mono nice zone', 80, 100, { baseline: 'alphabetic' }),
  rotated: (d) => d.text('mono nice zone', 80, 200, { rotation: 30 } as object),
  list: (d) => d.list(['some', 'more', ['nice', 'zones']], 80, 100, { listType: 'numbered' }),
};
const plain = new Map<string, Uint8Array>();

let jukto: Jukto;
let plainMetrics: number[];
const metrics = (doc: Doc) => [
  doc.currentLineHeight(true),
  doc.widthOfString('mono nice', { characterSpacing: 1 }),
  doc.heightOfString('some more nice zones on nine moon rooms', { width: 100 }),
];
beforeAll(async () => {
  for (const [name, draw] of Object.entries(drawings)) {
    plain.set(name, await make((d) => draw(d.font(buffer('Noto Sans')).fontSize(24))));
  }
  await make((d) => {
    plainMetrics = metrics(d.font(buffer('Noto Sans')));
  });
  jukto = await createJukto();
  jukto.registerFont(BN, fontBytes(BN));
  jukto.registerFont('OTF', fontBytes('Noto Sans Bengali OTF'));
  jukto.registerFont('Arabic', fontBytes('Noto Naskh Arabic'));
  jukto.registerFont('Thai', fontBytes('Noto Sans Thai'));
  jukto.registerFont('Latin', fontBytes('Noto Sans'), { fallback: true });
  await applyJukto(PDFDocument, jukto);
});
afterAll(() => jukto.dispose());

describe('fonts opened by PDFKit', () => {
  test('copy back exactly without any other change', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jukto-'));
    const path = join(dir, 'font.ttf');
    writeFileSync(path, fontBytes(BN));
    const lines = ['বাংলাদেশ', 'ক্ষুদ্র উদ্যোক্তার চালান', 'হোসেন স্বাস্থ্য পরীক্ষা', 'কৌতুক হোটেল সৌরভ'];
    const pdf = await make((doc) => {
      doc.registerFont('body', buffer(BN));
      doc.font(path).fontSize(20).text(lines[0]!).text(lines[1]!);
      doc
        .font('body')
        .text(lines[2]!)
        .font('Helvetica', 12)
        .text('Plain')
        .font(fontBytes(BN) as Buffer)
        .text(lines[3]!);
    });
    rmSync(dir, { recursive: true });
    const expected = [...lines.slice(0, 3), 'Plain', lines[3]].join('\n');
    expect(popplerText(pdf)).toBe(expected);
    expect(await pdfjsText(pdf)).toBe(expected);
    expect(validityProblems(pdf)).toBe('');
    // One copy of the font, however it was opened.
    expect(unpack(pdf).match(/\/FontFile2/g)).toHaveLength(1);
  });

  test.each(Object.keys(drawings))('look the same as before: %s', async (name) => {
    const before = plain.get(name)!;
    const after = await make((d) => drawings[name]!(d.font(buffer('Noto Sans')).fontSize(24)));
    expect(unpack(after)).toContain('/ActualText');
    const [a, b] = [popplerImage(before), popplerImage(after)];
    expect(inkOf(a)).toBeGreaterThan(200);
    expect(difference(a, b)).toBeLessThan(0.05);
  });

  test('keep their metrics', async () => {
    await make((d) => {
      metrics(d.font(buffer('Noto Sans'))).forEach((value, i) => {
        expect(value).toBeCloseTo(plainMetrics[i]!, 1);
      });
    });
  });

  test('can come from a collection; formats Jukto cannot read stay with PDFKit', async () => {
    const collection = toCollection([fontBytes('Noto Sans Thai'), fontBytes(BN)]);
    const pdf = await make((d) => d.font(Buffer.from(collection), 'NotoSansBengali-Regular').text('ক্ষুদ্র'));
    expect(popplerText(pdf)).toBe('ক্ষুদ্র');
    const { create } = await import('fontkit');
    const light = create(buffer('Inter')) as unknown as { getVariation(axes: object): never };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const variation = await make((d) =>
      d
        .font(light.getVariation({ wght: 700 }))
        .text('Bold')
        .text('again'),
    );
    expect(warn.mock.calls).toEqual([[expect.stringMatching(/PDFKit draws "Inter-Regular" itself.*variable font/)]]);
    warn.mockRestore();
    expect(unpack(variation)).not.toContain('/ActualText');
    expect(popplerText(variation)).toBe('Bold\nagain');
  });

  test('still work in form fields', async () => {
    const pdf = await make((d) => {
      d.font(buffer('Noto Sans'));
      d.initForm();
      d.formText('name', 50, 50, 200, 20, { value: 'abc' });
      d.text('mono', 50, 100);
    });
    expect(validityProblems(pdf)).toBe('');
    expect(popplerText(pdf)).toContain('mono');
  });

  test('stay with PDFKit when asked', async () => {
    await applyJukto(PDFDocument, jukto, { takeOver: false });
    const pdf = await make((d) => d.font(buffer(BN)).text('ক').font(BN).text('খ'));
    expect(unpack(pdf).match(/\/ActualText/g)).toHaveLength(1);
    await applyJukto(PDFDocument, jukto);
  });
});

describe('fonts registered with Jukto', () => {
  test('work by name, with fallbacks', async () => {
    const pdf = await make((d) => {
      d.font(BN, 18).text('চালান #123: Total');
      d.font([BN, 'Arabic']).text('চালান مرحبا', { features: { kern: false } as never });
      d.font('OTF').text('মোট কৌতুক');
    });
    expect(popplerText(pdf)).toContain('চালান #123: Total');
    expect(popplerText(pdf)).toContain('মোট কৌতুক');
    expect(validityProblems(pdf)).toBe('');
    await expect(make((d) => d.font([BN, 'none']))).rejects.toMatchObject({ code: 'FONT_UNKNOWN' });
  });

  test.each<DocOptions>([
    { compress: false },
    { pdfVersion: '1.7', userPassword: '', ownerPassword: 'owner', permissions: { copying: true } },
    { tagged: true, bufferPages: true },
    { font: BN },
  ])('work with %j', async (options) => {
    const pdf = await make((d) => d.font(BN).fontSize(20).text('গোপন চালান'), options);
    expect(popplerText(pdf)).toBe('গোপন চালান');
    expect(validityProblems(pdf)).toBe('');
  });

  test('fill justified lines exactly', async () => {
    const pdf = await make(
      (d) =>
        d.font(BN).fontSize(16).text('মেসার্স ক্ষুদ্র উদ্যোক্তা স্টোর, ৪২ মিরপুর রোড, ধানমন্ডি, ঢাকা ১২০৫। পণ্যের বিবরণ', 60, 60, {
          width: 200,
          align: 'justify',
        }),
      { compress: false },
    );
    const line = popplerImage(pdf, { dpi: 72 });
    let right = 0;
    for (let y = 60; y < 78; y++)
      for (let x = 0; x < line.width; x++) if (line.data[(y * line.width + x) * 4]! < 128) right = Math.max(right, x);
    expect(Math.abs(right - 260)).toBeLessThanOrEqual(2);
  });

  test('cannot be used for form fields, and say so', async () => {
    const pdf = make((d) => {
      d.font(BN);
      d.initForm();
    });
    await expect(pdf).rejects.toMatchObject({ code: 'BAD_OPTION' });
  });
});

describe('juktoText()', () => {
  test('wraps scripts without spaces, aligns and moves on', async () => {
    const text = 'ขอบคุณที่ใช้บริการของเรา สินค้าสามารถเปลี่ยนหรือคืนได้ภายในเจ็ดวัน';
    let y = 0;
    const pdf = await make((d) => {
      d.font('Thai').fontSize(16).juktoText(text, 60, 60, { width: 150, align: 'center', lineGap: 4, language: 'th' });
      y = d.y;
      d.juktoText('จบ');
    });
    const { lines } = jukto.layout(text, { font: 'Thai', size: 16, maxWidth: 150 });
    expect(popplerText(pdf).split('\n').slice(0, -1).join('')).toBe(lines.map((l) => l.text).join(''));
    const { lineHeight } = jukto.measure('', { font: 'Thai', size: 16 });
    expect(y).toBeCloseTo(60 + lines.length * (lineHeight + 4), 3);
  });

  test('continues on new pages and keeps the colour', async () => {
    const pdf = await make(
      (d) =>
        d
          .font(BN)
          .fontSize(40)
          .fillColor('red')
          .juktoText(Array.from({ length: 30 }, () => 'ক্ষ').join('\n')),
      { compress: false },
    );
    const pages = Buffer.from(pdf)
      .toString('latin1')
      .match(/\/Type \/Page\n/g)!;
    expect(pages.length).toBeGreaterThan(1);
    expect(popplerText(pdf).split('\n')).toHaveLength(30);
    expect(
      Buffer.from(pdf)
        .toString('latin1')
        .match(/1 0 0 scn/g)!.length,
    ).toBe(pages.length);
  });

  test('needs a Jukto font', async () => {
    await expect(make((d) => d.font('Helvetica').juktoText('a'))).rejects.toMatchObject({ code: 'BAD_OPTION' });
  });
});

test('errors while writing fonts reach the caller of end()', async () => {
  const early = await createJukto();
  early.registerFont(BN, fontBytes(BN));
  await applyJukto(PDFDocument, early);
  const pdf = make((d) => {
    d.font(BN).text('ক');
    early.dispose();
  });
  await expect(pdf).rejects.toMatchObject({ code: 'DISPOSED' });
  await applyJukto(PDFDocument, jukto);
});
