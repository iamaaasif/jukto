import { createJukto, type Jukto } from '@jukto/core';
import PDFDocument from 'pdfkit';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { popplerText } from '../../../tests/support/extract.ts';
import { fontBytes } from '../../../tests/support/fonts.ts';
import { applyJukto } from '../src/index.ts';

type Doc = PDFKit.PDFDocument;
const BN = 'Noto Sans Bengali';
const AR = 'Arabic';
/** The second line starts with a Latin word. */
const MIXED = 'اشترى العميل جهازا من شركة Samsung Galaxy بسعر جيد. ثم دفع المبلغ كاملا.';

let jukto: Jukto;
/** Everything the adapter has laid out: the text, its direction and where it was drawn. */
let drawn: { text: string; rtl: boolean; x: number; y: number; width: number }[] = [];
beforeAll(async () => {
  jukto = await createJukto();
  jukto.registerFont(BN, fontBytes(BN));
  jukto.registerFont(AR, fontBytes('Noto Naskh Arabic'));
  jukto.registerFont('Latin', fontBytes('Noto Sans'), { fallback: true });
  const create = jukto.createDocument.bind(jukto);
  jukto.createDocument = (options) => {
    const document = create(options);
    const draw = document.drawLayout.bind(document);
    document.drawLayout = (layout, x, y, how) => {
      for (const line of layout.lines) {
        drawn.push({ text: line.text, rtl: line.rtl, x: x + line.x, y, width: line.width });
      }
      return draw(layout, x, y, how);
    };
    return document;
  };
  await applyJukto(PDFDocument, jukto);
});
beforeEach(() => {
  drawn = [];
});
afterAll(() => jukto.dispose());

const make = (draw: (doc: Doc) => void, options: PDFKit.PDFDocumentOptions = {}): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, ...options });
    const parts: Buffer[] = [];
    doc.on('data', (part: Buffer) => parts.push(part));
    doc.on('end', () => resolve(new Uint8Array(Buffer.concat(parts))));
    doc.on('error', reject);
    draw(doc);
    doc.end();
  });

test('all lines of a paragraph have its direction, and stay inside the margin', async () => {
  await make((d) => d.font(AR, 14).text(MIXED, 50, 50, { width: 170, align: 'right' }));
  expect(drawn.length).toBeGreaterThan(2);
  expect(drawn.some((l) => /^[A-Z]/.test(l.text))).toBe(true);
  for (const line of drawn) {
    expect(line.rtl, line.text).toBe(true);
    expect(line.x + line.width, line.text).toBeCloseTo(220, 1);
    expect(line.text).toBe(line.text.trimEnd());
  }
});

test('each paragraph, list item and continued text finds its own direction', async () => {
  const both = `${MIXED}\nSamsung sells phones, also in \u0627\u0644\u0642\u0627\u0647\u0631\u0629 and Dhaka.\n${MIXED}`;
  await make(
    (d) => {
      d.on('pageAdded', () => void d.text('Header', 50, 10, { lineBreak: false }).text('', 50, 50));
      d.font(AR, 14).text(both, 50, 60, { width: 170 });
    },
    { size: [300, 150] },
  );
  const body = drawn.filter((l) => l.text !== 'Header');
  expect(body.length).toBeLessThan(drawn.length);
  const directions = body.map((l) => l.rtl);
  const latin = directions.indexOf(false);
  const after = directions.lastIndexOf(false);
  expect(latin).toBeGreaterThan(2);
  expect(directions.slice(latin, after + 1)).not.toContain(true);
  expect(directions.slice(after + 1).length).toBeGreaterThan(2);
  expect(directions.slice(after + 1)).not.toContain(false);

  drawn = [];
  await make((d) => d.font(AR, 14).list([MIXED, 'Plain words'], 50, 50, { width: 200 }));
  expect(drawn.map((l) => l.rtl)).toEqual([...drawn.slice(1).map(() => true), false]);

  drawn = [];
  await make((d) => d.font(AR, 14).text('اشترى ', 50, 50, { width: 400, continued: true }).text('Samsung 5'));
  expect(drawn.map((l) => l.rtl)).toEqual([true, true]);

  drawn = [];
  await make((d) => d.font(AR, 14).text('Samsung 5.', 50, 50, { width: 400, direction: 'rtl', language: 'ar' }));
  expect(drawn.map((l) => l.rtl)).toEqual([true]);
});

test('a word that is wider than its column is cut between syllables', async () => {
  const word = 'উদ্যোক্তার';
  const syllables = ['উ', 'দ্যো', 'ক্তা', 'র'];
  for (const width of [60, 40, 25, 18, 5]) {
    drawn = [];
    await make((d) => d.font(BN, 12).text(`${word} ${word}`, 50, 50, { width }));
    const lines = drawn.map((l) => l.text.replaceAll(' ', ''));
    expect(lines.join(''), `${width}`).toBe(word + word);
    for (const line of lines) {
      let rest = line;
      while (rest) {
        const next = syllables.find((s) => rest.startsWith(s));
        expect(next, `${line} at ${width}`).toBeDefined();
        rest = rest.slice(next!.length);
      }
    }
    if (width >= 25) for (const line of drawn) expect(line.width).toBeLessThanOrEqual(width + 0.01);
  }
});

test('an ellipsis never follows half a syllable', async () => {
  for (let width = 30; width < 70; width += 2) {
    drawn = [];
    await make((d) => d.font(BN, 12).text('উদ্যোক্তার ক্ষুদ্র চালান', 50, 50, { width, height: 15, ellipsis: true }));
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.text, `${width}`).toMatch(/^(উদ্যোক্তার ক্ষুদ্র|উদ্যোক্তার ক্ষু|উদ্যোক্তার|উদ্যোক্তা|উদ্যো|উ|)…$/);
  }
});

test('a soft hyphen at the end of a line does not lose the place', async () => {
  await make((d) => d.font(AR, 14).text(`السيارات auto\u00admobile ${MIXED}`, 50, 50, { width: 100 }));
  expect(drawn.length).toBeGreaterThan(4);
  expect(drawn.every((l) => l.rtl)).toBe(true);
});

test('juktoText() keeps its place when a page handler writes something', async () => {
  const text = 'ক্ষুদ্র উদ্যোক্তার চালান '.repeat(20);
  const bytes = await make(
    (d) => {
      d.on('pageAdded', () => void d.text('Header', 200, 5, { lineBreak: false }));
      d.font(BN, 12).juktoText(text, 20, 20, { width: 200 });
      expect(d.x).toBe(20);
    },
    { size: [300, 120], margin: 10 },
  );
  const body = drawn.filter((l) => l.text !== 'Header');
  expect(new Set(body.map((l) => l.x))).toEqual(new Set([20]));
  expect((await popplerText(bytes)).match(/Header/g)?.length).toBeGreaterThan(1);
});

test('fonts of finished documents are freed, those of open ones are not', async () => {
  const base = fontBytes('Hind Siliguri');
  /** The same font with another checksum in `head`, as if each customer had their own. */
  const variant = (n: number): Buffer => {
    const bytes = Buffer.from(base);
    for (let i = 0; i < bytes.readUInt16BE(4); i++) {
      const record = 12 + i * 16;
      if (bytes.toString('latin1', record, record + 4) === 'head')
        bytes.writeUInt32BE(n, bytes.readUInt32BE(record + 8) + 8);
    }
    return bytes;
  };
  const open = new PDFDocument();
  open.resume();
  open.font(variant(1)).text('ক্ষুদ্র');
  const before = jukto.memoryBytes;
  const count = Math.ceil((80 * 1024 * 1024) / base.length);
  for (let n = 2; n < count; n++) await make((d) => d.font(variant(n)).text('ক্ষুদ্র'));
  expect(jukto.memoryBytes - before).toBeLessThan(60 * 1024 * 1024);
  open.text('উদ্যোক্তার');
  open.end();
  expect(drawn.at(-1)!.text).toBe('উদ্যোক্তার');
}, 120_000);

test('a PDFKit that writes text in another way is reported', async () => {
  class Later extends PDFDocument {
    _fragment() {
      const doc = this as unknown as { addContent(content: string): void };
      for (const line of ['BT', '10 20 Td', 'ET']) doc.addContent(line);
    }
  }
  await applyJukto(Later, jukto);
  expect(() => new Later().font(BN).text('ক', 10, 10)).toThrow(/This version of PDFKit/);
});
