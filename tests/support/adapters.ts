import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as fork from '@cantoo/pdf-lib';
import type { Jukto } from '@jukto/core';
import { applyJukto as applyToJsPdf } from '@jukto/jspdf';
import { attach } from '@jukto/pdf-lib';
import { applyJukto as applyToPdfKit } from '@jukto/pdfkit';
import { jsPDF } from 'jspdf';
import * as original from 'pdf-lib';
import PDFDocument from 'pdfkit';
import { type CorpusCase, PAGE } from './corpus.ts';
import { optionsOf } from './draw.ts';

/** Draws every case on a page of its own, through a library's public API. */
export type Draw = (jukto: Jukto, cases: readonly CorpusCase[]) => Promise<Uint8Array>;

const lineHeightOf = (jukto: Jukto, c: CorpusCase): number =>
  jukto.measure('', { font: c.font, size: c.size }).lineHeight;

const withPdfLib =
  ({ PDFDocument: Doc }: typeof original): Draw =>
  async (jukto, cases) => {
    const pdf = await Doc.create();
    const jk = attach(pdf, jukto);
    for (const c of cases)
      jk.drawText(pdf.addPage([PAGE.width, PAGE.height]), c.text, { ...optionsOf(c), x: PAGE.x, y: PAGE.y });
    return pdf.save();
  };

export const ADAPTERS: Record<string, Draw> = {
  'pdf-lib': withPdfLib(original),
  '@cantoo/pdf-lib': withPdfLib(fork as unknown as typeof original),

  jspdf: async (jukto, cases) => {
    await applyToJsPdf(jsPDF, jukto);
    const format = [PAGE.width, PAGE.height];
    const doc = new jsPDF({ unit: 'pt', format, orientation: 'landscape' });
    cases.forEach((c, i) => {
      if (i > 0) doc.addPage(format, 'landscape');
      doc.addJuktoFont(c.font, c.id);
      doc.setFont(c.id).setFontSize(c.size);
      const { maxWidth, align, letterSpacing, features, language } = c;
      const rtl = c.script === 'Arab' || c.script === 'Hebr';
      // jsPDF aligns around x, core inside a box from x on.
      const { width } = jukto.layout(c.text, optionsOf(c));
      const side = align === 'center' || align === 'justify' ? align : rtl || align === 'right' ? 'right' : 'left';
      const x = side === 'right' ? PAGE.x + width : side === 'center' ? PAGE.x + width / 2 : PAGE.x;
      doc.text(c.text, x, PAGE.height - PAGE.y, {
        align: side,
        lineHeightFactor: lineHeightOf(jukto, c) / c.size,
        language,
        ...(maxWidth && { maxWidth }),
        ...(letterSpacing && { charSpace: letterSpacing }),
        ...(features && { features }),
      });
    });
    return new Uint8Array(doc.output('arraybuffer'));
  },

  pdfkit: async (jukto, cases) => {
    await applyToPdfKit(PDFDocument, jukto);
    const doc = new PDFDocument({ autoFirstPage: false });
    const parts: Buffer[] = [];
    doc.on('data', (part: Buffer) => parts.push(part));
    const done = new Promise((resolve) => doc.on('end', resolve));
    for (const c of cases) {
      doc.addPage({ size: [PAGE.width, PAGE.height], margin: 10 });
      const { ascent } = jukto.measure('', { font: c.font, size: c.size });
      doc.font(c.font, c.size).juktoText(c.text, PAGE.x, PAGE.height - PAGE.y - ascent, {
        // A page box has a width; core's box is as wide as the text by default.
        width: c.maxWidth ?? jukto.layout(c.text, optionsOf(c)).width,
        language: c.language,
        ...(c.align && { align: c.align }),
        ...(c.letterSpacing && { characterSpacing: c.letterSpacing }),
        ...(c.features && { features: c.features }),
      });
    }
    doc.end();
    await done;
    return new Uint8Array(Buffer.concat(parts));
  },
};

// `tools/test-php.sh` leaves what dompdf drew here, once per PHP version and
// way of shaping.
const drawn = new URL('../../.corpus-pdfs/', import.meta.url);
export const PHP_FILES = existsSync(drawn) ? readdirSync(drawn).filter((name) => name.endsWith('.pdf')) : [];
for (const name of PHP_FILES) {
  ADAPTERS[name.replace('.pdf', '')] = async () => new Uint8Array(readFileSync(new URL(name, drawn)));
}
