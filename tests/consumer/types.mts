import { createJukto, type LayoutResult } from '@jukto/core';
import { applyJukto as applyToJsPdf } from '@jukto/jspdf';
import { attach, type DrawnText } from '@jukto/pdf-lib';
import { applyJukto as applyToPdfKit, type JuktoTextOptions } from '@jukto/pdfkit';
import { jsPDF } from 'jspdf';
import { degrees, PDFDocument, rgb } from 'pdf-lib';
import PDFKit from 'pdfkit';

const jukto = await createJukto({ cacheSize: 10 });
const pdf = await PDFDocument.create();
const jk = attach(pdf, jukto);
const drawn: DrawnText = jk.drawText(pdf.addPage(), 'ক', {
  font: 'bn',
  size: 10,
  color: rgb(0, 0, 0),
  rotate: degrees(10),
  align: 'justify',
});
const layout: LayoutResult = drawn.layout;
const bytes: Uint8Array = await jk.save({ useObjectStreams: false });
// @ts-expect-error size is required
jk.drawText(pdf.getPage(0), 'ক', { font: 'bn' });
// @ts-expect-error not an option of pdf-lib's save()
await jk.save({ nonsense: 1 });

await applyToJsPdf(jsPDF, jukto);
const doc: jsPDF = new jsPDF().addJuktoFont(['bn', 'latin'], 'body', 'bold');
doc.text('ক', 10, 10, { language: 'bn', features: { liga: false } });
// @ts-expect-error a font name is required
doc.addJuktoFont();

await applyToPdfKit(PDFKit, jukto, { takeOver: false });
const options: JuktoTextOptions = { width: 100, align: 'justify', language: 'th' };
new PDFKit().font(['bn', 'latin'], 12).juktoText('ক', options).juktoText('খ', 10, 20, options);
// @ts-expect-error not an alignment
new PDFKit().juktoText('ক', { align: 'middle' });

export { bytes, layout };
