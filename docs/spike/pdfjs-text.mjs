import fs from 'node:fs';
const deps = process.argv[2];
const pdfjs = await import(deps + '/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
for (const f of process.argv.slice(3)) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(f)), useSystemFonts: false }).promise;
  const page = await doc.getPage(1); const tc = await page.getTextContent();
  console.log('==', f.split('/').pop()); console.log(tc.items.map(i => i.str + (i.hasEOL ? '\n' : '')).join(''));
}
