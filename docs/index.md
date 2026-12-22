---

layout: page
description: Bangla and other complex scripts in PDFs made with pdf-lib, jsPDF, PDFKit and dompdf, drawn and copied correctly.
---

<JuktoHome />

<div class="vp-doc jukto-home">

## Add it to your library

::: code-group

```js [jsPDF]
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/jspdf';
import { jsPDF } from 'jspdf';

const jukto = await createJukto();
const font = await fetch('/fonts/NotoSansBengali-Regular.ttf');
jukto.registerFont('Bangla', await font.arrayBuffer());
await applyJukto(jsPDF, jukto);

const doc = new jsPDF();
doc.addJuktoFont('Bangla').setFont('Bangla');
doc.text('ক্ষুদ্র উদ্যোক্তার চালান', 20, 30);
```

```js [pdf-lib]
import { readFile } from 'node:fs/promises';
import { createJukto } from '@jukto/core';
import { attach } from '@jukto/pdf-lib';
import { PDFDocument } from 'pdf-lib';

const jukto = await createJukto();
jukto.registerFont('Bangla', await readFile('NotoSansBengali-Regular.ttf'));

const pdf = await PDFDocument.create();
const text = attach(pdf, jukto);
text.drawText(pdf.addPage(), 'ক্ষুদ্র উদ্যোক্তার চালান', { x: 50, y: 750, size: 24, font: 'Bangla' });
const bytes = await text.save();
```

```js [PDFKit]
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/pdfkit';
import PDFDocument from 'pdfkit';

await applyJukto(PDFDocument, await createJukto());

const doc = new PDFDocument();
doc.font('NotoSansBengali-Regular.ttf').text('ক্ষুদ্র উদ্যোক্তার চালান');
doc.end();
```

```php [dompdf]
<?php

use Dompdf\Dompdf;
use Jukto\Dompdf\Jukto;
use Jukto\Dompdf\JuktoCanvas;

require 'vendor/autoload.php';

Jukto::configure(['fonts' => ['Bangla' => __DIR__ . '/NotoSansBengali-Regular.ttf']]);
$dompdf = new Dompdf(['pdfBackend' => JuktoCanvas::class]);
$dompdf->loadHtml('<p style="font-family: Bangla">ক্ষুদ্র উদ্যোক্তার চালান</p>', 'UTF-8');
$dompdf->render();
$pdf = $dompdf->output();
```

:::

Each library has its own page: [jsPDF](./guide/jspdf), [pdf-lib](./guide/pdf-lib), [PDFKit](./guide/pdfkit),
[dompdf and Laravel](./guide/dompdf).

## What you get

- Conjuncts, vowel signs, reph and ya-phala where the font wants them.
- Text that people can search for and copy, checked in three PDF readers.
- Lines that break between syllables, never inside one.
- Hindi, Tamil, Arabic, Hebrew, Thai and other scripts through the same code.
- Small files: only the glyphs in use are embedded.

It is free, under the MIT licence. [What is supported, and what is not](./guide/support).

</div>
