import { createJukto, type LayoutResult } from '@jukto/core';
import { attach, type DrawnText } from '@jukto/pdf-lib';
import { degrees, PDFDocument, rgb } from 'pdf-lib';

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

export { bytes, layout };
