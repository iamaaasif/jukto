# pdf-lib

```sh
npm install pdf-lib @jukto/core @jukto/pdf-lib
```

Works with `pdf-lib` 1.17 and with its maintained fork `@cantoo/pdf-lib`.

## A first document

```js
import { readFile, writeFile } from 'node:fs/promises';
import { createJukto } from '@jukto/core';
import { attach } from '@jukto/pdf-lib';
import { PDFDocument } from 'pdf-lib';

const jukto = await createJukto();
jukto.registerFont('Bangla', await readFile('NotoSansBengali-Regular.ttf'));

const pdf = await PDFDocument.create();
const page = pdf.addPage();
const text = attach(pdf, jukto);
text.drawText(page, 'ক্ষুদ্র উদ্যোক্তার চালান', { x: 50, y: 750, size: 24, font: 'Bangla' });

await writeFile('invoice.pdf', await text.save());
```

Save with `text.save()` instead of `pdf.save()`: it adds the fonts first. If
something else saves the document, call `await text.finalize()` before that.

Create Jukto once and use it for all documents. It remembers what it has
shaped.

## Wrapping and alignment

<!-- snippet: pdf-lib -->

```js
import { rgb } from 'pdf-lib';

const { box } = text.drawText(page, 'এই চালানের মূল্য ১৫ দিনের মধ্যে পরিশোধ করুন।', {
  x: 50,
  y: 700,
  size: 12,
  font: 'Bangla',
  maxWidth: 200,
  align: 'justify',
  lineHeight: 20,
  color: rgb(0.15, 0.2, 0.55),
});
// Continue below the text.
text.drawText(page, 'ধন্যবাদ', { x: 50, y: box.y - 20, size: 12, font: 'Bangla' });
```

`y` is the baseline of the first line. `box` is the area the text takes, with
`y` at its bottom edge. `align` can be `left`, `center`, `right` or `justify`;
`start` (the default) and `end` follow the direction of the text.

`opacity` and `rotate` work as in pdf-lib.

## Measuring

<!-- snippet: pdf-lib -->

```js
const total = '৳ ১,২৩৪';
const { width } = text.measureText(total, { size: 14, font: 'Bangla' });
text.drawText(page, total, { x: 545 - width, y: 600, size: 14, font: 'Bangla' });
```

## Several fonts

<!-- snippet: pdf-lib -->

```js
// For characters that no other font has.
jukto.registerFont('Latin', await readFile('NotoSans-Regular.ttf'), { fallback: true });
text.drawText(page, 'চালান INV-42', { x: 50, y: 550, size: 14, font: 'Bangla' });
// Or choose the order yourself.
text.drawText(page, 'চালান INV-42', { x: 50, y: 520, size: 14, font: ['Latin', 'Bangla'] });
```

## Documents that exist already

<!-- snippet: pdf-lib -->

```js
const form = await PDFDocument.load(await text.save());
const onForm = attach(form, jukto);
onForm.drawText(form.getPage(0), 'পরিশোধিত', { x: 400, y: 780, size: 20, font: 'Bangla' });
await writeFile('paid.pdf', await onForm.save());
```

A complete invoice with a table is in
[examples/pdf-lib-invoice](https://github.com/iamaaasif/jukto/tree/main/examples/pdf-lib-invoice).
All options are in the [API reference](/api/@jukto/pdf-lib).
