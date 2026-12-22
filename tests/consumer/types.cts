import core = require('@jukto/core');
import adapter = require('@jukto/pdf-lib');
import pdfLib = require('pdf-lib');

export async function run(): Promise<Uint8Array> {
  const jukto: core.Jukto = await core.createJukto();
  const pdf = await pdfLib.PDFDocument.create();
  const jk = adapter.attach(pdf, jukto);
  const { width } = jk.measureText('ক', { font: 'bn', size: 10 });
  jk.drawText(pdf.addPage(), 'ক', { font: 'bn', size: 10, x: width });
  return jk.save();
}
