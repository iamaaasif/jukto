import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createJukto } from '@jukto/core';
import { attach } from '@jukto/pdf-lib';
import { PDFDocument } from 'pdf-lib';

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
console.log('esm ok');
