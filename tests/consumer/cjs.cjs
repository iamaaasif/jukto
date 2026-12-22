const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createJukto, JuktoError } = require('@jukto/core');
const { attach } = require('@jukto/pdf-lib');
const { PDFDocument } = require('pdf-lib');

(async () => {
  const font = readFileSync('fonts/NotoSansBengali-Regular.ttf');
  for (const options of [{}, { wasm: 'inline', subsetWasm: 'inline' }]) {
    const jukto = await createJukto(options);
    jukto.registerFont('bn', font);
    const pdf = await PDFDocument.create();
    attach(pdf, jukto).drawText(pdf.addPage(), 'ক্ষুদ্র', { font: 'bn', size: 20, x: 20, y: 200 });
    const file = Buffer.from(await pdf.save({ useObjectStreams: false })).toString('latin1');
    assert.match(file, /\+NotoSansBengali-Regular/);
    assert.throws(() => jukto.layout('ক', { font: 'none', size: 10 }), JuktoError);
  }
  console.log('cjs ok');
})();
