# jsPDF

```sh
npm install jspdf @jukto/core @jukto/jspdf
```

Works with jsPDF 4.2 and later, in browsers and in Node.

## A first document

```js
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/jspdf';
import { jsPDF } from 'jspdf';

const font = await fetch('/fonts/NotoSansBengali-Regular.ttf');
const jukto = await createJukto();
jukto.registerFont('Bangla', await font.arrayBuffer());
await applyJukto(jsPDF, jukto);

const doc = new jsPDF();
doc.addJuktoFont('Bangla');
doc.setFont('Bangla');
doc.text('ক্ষুদ্র উদ্যোক্তার চালান', 20, 30);
doc.save('invoice.pdf');
```

Call `applyJukto()` once, before you create documents. After that, `text()`,
`getTextWidth()`, `splitTextToSize()` and plugins built on them, such as
jspdf-autotable, are correct for fonts added with `addJuktoFont()`. All other
fonts work as before.

## Wrapping and alignment

These are jsPDF's own options:

<!-- snippet: jspdf -->

```js
doc.text('এই চালানের মূল্য ১৫ দিনের মধ্যে পরিশোধ করুন।', 105, 50, {
  align: 'center',
  maxWidth: 60,
  lineHeightFactor: 1.6,
});
```

Lines never break inside a syllable.

## Styles and several fonts

<!-- snippet: jspdf -->

```js
jukto.registerFont('Bangla Serif', await (await fetch('/fonts/NotoSerifBengali-Regular.ttf')).arrayBuffer());
jukto.registerFont('Latin', await (await fetch('/fonts/NotoSans-Regular.ttf')).arrayBuffer());

// Latin fills in the characters the Bangla font does not have.
doc.addJuktoFont(['Bangla', 'Latin'], 'Invoice');
// There is no fake bold: say which file to use.
doc.addJuktoFont(['Bangla Serif', 'Latin'], 'Invoice', 'bold');

doc.setFont('Invoice').text('চালান INV-42', 20, 80);
doc.setFont('Invoice', 'bold').text('মোট ৳ ১,২৩৪', 20, 90);
```

## Tables

[jspdf-autotable](https://github.com/simonbengtsson/jsPDF-AutoTable) needs only
the name of the font:

<!-- snippet: jspdf -->

```js
import { autoTable } from 'jspdf-autotable';

autoTable(doc, {
  head: [['বিবরণ', 'মূল্য']],
  body: [
    ['জামদানি শাড়ি', '৳ ৮,৫০০'],
    ['মিষ্টি দই', '৳ ১,২৩৪'],
  ],
  // The headings are bold unless you say so, and this font has no bold.
  styles: { font: 'Bangla', fontStyle: 'normal' },
  headStyles: { fontStyle: 'normal' },
});
```

## HTML

`doc.html()` works too. Use the name of a Jukto font as `font-family`. The
browser measures the words and jsPDF places them one by one, so spaces can
look a little uneven. This makes the browser measure exactly:

```css
.invoice {
  font-family: Bangla;
  text-rendering: geometricPrecision;
}
```

## Arabic, Hebrew and other right-to-left text

A paragraph runs in the direction of its first letter, also after
`splitTextToSize()` has cut it into lines. If the first letter is one of the
other direction, say so with `direction`. `R2L` is not needed.

<!-- snippet: jspdf -->

```js
const file = await fetch('/fonts/NotoNaskhArabic-Regular.ttf');
jukto.registerFont('Arabic', await file.arrayBuffer());
jukto.registerFont('Latin', await (await fetch('/fonts/NotoSans-Regular.ttf')).arrayBuffer());
doc.addJuktoFont(['Arabic', 'Latin'], 'Receipt').setFont('Receipt');
doc.text('Jukto: شكرا لزيارتكم', 190, 100, { align: 'right', direction: 'rtl' });
```

## Limits

Form fields (AcroForm) use jsPDF's own fonts. Text rendering modes such as
outlines work; vertical text does not exist in jsPDF.

There is a certificate generator in
[examples/jspdf-certificate](https://github.com/iamaaasif/jukto/tree/main/examples/jspdf-certificate).
