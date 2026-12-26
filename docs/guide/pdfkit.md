# PDFKit

```sh
npm install pdfkit @jukto/core @jukto/pdfkit
```

PDFKit joins letters by itself, but the text cannot be searched or copied
correctly. Jukto repairs that without changes to the rest of your code.

## A first document

```js
import { createWriteStream } from 'node:fs';
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/pdfkit';
import PDFDocument from 'pdfkit';

await applyJukto(PDFDocument, await createJukto());

const doc = new PDFDocument();
doc.pipe(createWriteStream('report.pdf'));
doc.font('NotoSansBengali-Regular.ttf').fontSize(20).text('পরীক্ষার ফলাফল');
doc.end();
```

Call `applyJukto()` once, before you create documents. PDFKit's `text()`,
`list()`, tables and measuring functions keep working. Lines break where PDFKit
breaks them. Only words that are wider than their column differ: they are cut
between syllables, never inside one.

If you want Jukto only for its own fonts, pass `{ takeOver: false }` as the
third argument.

## Fonts that help each other out

<!-- snippet: pdfkit -->

```js
jukto.registerFont('Bangla', await readFile('NotoSansBengali-Regular.ttf'));
jukto.registerFont('Latin', await readFile('NotoSans-Regular.ttf'));
doc.font(['Bangla', 'Latin']).text('রোল INV-42');
```

## Scripts without spaces

Thai has no spaces between words, so PDFKit does not know where a line may
end. `juktoText()` does:

<!-- snippet: pdfkit -->

```js
doc.font('NotoSansThai-Regular.ttf');
doc.juktoText('ใบเสร็จรับเงินและใบกำกับภาษีอิเล็กทรอนิกส์', { width: 160, align: 'left' });
```

## Arabic, Hebrew and other right-to-left text

A paragraph runs in the direction of its first letter. If that is a letter of
the other direction, say so:

<!-- snippet: pdfkit -->

```js
jukto.registerFont('Arabic', await readFile('NotoNaskhArabic-Regular.ttf'));
jukto.registerFont('Latin', await readFile('NotoSans-Regular.ttf'));
doc.font(['Arabic', 'Latin']).text('Jukto: شكرا لزيارتكم', { align: 'right', direction: 'rtl' });
```

## Limits

- Form fields use PDFKit's own fonts.
- Standard fonts such as Helvetica are left alone.
- `juktoText()` has no `continued`.
- PDFKit's `subset: 'PDF/A-1b'` asks for a list of the glyphs in each font
  (`CIDSet`), which Jukto does not write. Later versions of PDF/A do not need it.

An exam result served by Express is in
[examples/express-pdfkit](https://github.com/iamaaasif/jukto/tree/main/examples/express-pdfkit).
