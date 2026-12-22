import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createJukto } from '@jukto/core';
import { applyJukto as applyToJsPdf } from '@jukto/jspdf';
import { attach } from '@jukto/pdf-lib';
import { applyJukto as applyToPdfKit } from '@jukto/pdfkit';
import { jsPDF } from 'jspdf';
import { PDFDocument } from 'pdf-lib';
import PDFKit from 'pdfkit';

const font = readFileSync('fonts/NotoSansBengali-Regular.ttf');
for (const options of [{}, { wasm: 'inline', subsetWasm: 'inline' }]) {
  const jukto = await createJukto(options);
  jukto.registerFont('bn', font);
  const pdf = await PDFDocument.create();
  attach(pdf, jukto).drawText(pdf.addPage(), 'ক্ষুদ্র', { font: 'bn', size: 20, x: 20, y: 200 });
  const file = Buffer.from(await pdf.save({ useObjectStreams: false })).toString('latin1');
  assert.match(file, /\/FontFile2 \d+ 0 R/);
  assert.match(file, /\+NotoSansBengali-Regular/);
}

const jukto = await createJukto();
jukto.registerFont('bn', font);
await applyToJsPdf(jsPDF, jukto);
const doc = new jsPDF();
doc.addJuktoFont('bn').setFont('bn').text('ক্ষুদ্র', 20, 20);
assert.match(doc.output(), /\+NotoSansBengali-Regular/);

await applyToPdfKit(PDFKit, jukto);
const kit = new PDFKit({ compress: false });
const chunks = [];
kit.on('data', (chunk) => chunks.push(chunk));
const done = new Promise((resolve) => kit.on('end', resolve));
kit.font(font).text('ক্ষুদ্র').font('bn').juktoText('ক্ষুদ্র').end();
await done;
assert.match(Buffer.concat(chunks).toString('latin1'), /\+NotoSansBengali-Regular/);
console.log('esm ok');
