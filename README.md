# Jukto

Bangla and other complex scripts in PDFs, drawn and copied correctly, for
**pdf-lib**, **jsPDF**, **PDFKit** and **dompdf**.

[![CI](https://github.com/iamaaasif/jukto/actions/workflows/ci.yml/badge.svg)](https://github.com/iamaaasif/jukto/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@jukto/core)](https://www.npmjs.com/package/@jukto/core)
[![size](https://img.shields.io/bundlejs/size/@jukto/core)](https://iamaaasif.github.io/jukto/guide/performance)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/iamaaasif/jukto/badge)](https://scorecard.dev/viewer/?uri=github.com/iamaaasif/jukto)
[![licence](https://img.shields.io/badge/licence-MIT-27348b)](LICENSE)

[বাংলায় পড়ুন](README.bn.md)

![The same invoice made by jsPDF alone, with loose letters, and by jsPDF with Jukto, with the letters joined](docs/public/before-after.png)

The code, the font and the text are the same on both sides. PDF libraries put
one letter after the other; Bangla needs them joined. Jukto does that with
HarfBuzz, the engine in Chrome and Firefox, and makes sure that the text can be
searched and copied afterwards.

[Playground](https://iamaaasif.github.io/jukto/playground) ·
[Documentation](https://iamaaasif.github.io/jukto/) ·
[Why your Bangla PDF is broken](https://iamaaasif.github.io/jukto/guide/why)

## Quick start

Each example is a complete program. Put
[NotoSansBengali-Regular.ttf](fonts/NotoSansBengali-Regular.ttf) next to it, and
save the JavaScript ones as `.mjs` files.

### pdf-lib

```sh
npm install pdf-lib @jukto/core @jukto/pdf-lib
```

```js
import { readFile, writeFile } from 'node:fs/promises';
import { createJukto } from '@jukto/core';
import { attach } from '@jukto/pdf-lib';
import { PDFDocument } from 'pdf-lib';

const jukto = await createJukto();
jukto.registerFont('Bangla', await readFile('NotoSansBengali-Regular.ttf'));

const pdf = await PDFDocument.create();
const text = attach(pdf, jukto);
text.drawText(pdf.addPage(), 'ক্ষুদ্র উদ্যোক্তার চালান', { x: 50, y: 750, size: 24, font: 'Bangla' });
await writeFile('invoice.pdf', await text.save());
```

### jsPDF

```sh
npm install jspdf @jukto/core @jukto/jspdf
```

```js
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/jspdf';
import { jsPDF } from 'jspdf';

// In a browser, with the font in the site's fonts folder. In Node, use readFile() as above.
const font = await fetch('/fonts/NotoSansBengali-Regular.ttf');
const jukto = await createJukto();
jukto.registerFont('Bangla', await font.arrayBuffer());
await applyJukto(jsPDF, jukto);

const doc = new jsPDF();
doc.addJuktoFont('Bangla').setFont('Bangla');
doc.text('ক্ষুদ্র উদ্যোক্তার চালান', 20, 30);
doc.save('invoice.pdf');
```

### PDFKit

```sh
npm install pdfkit @jukto/core @jukto/pdfkit
```

```js
import { createWriteStream } from 'node:fs';
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/pdfkit';
import PDFDocument from 'pdfkit';

await applyJukto(PDFDocument, await createJukto());

const doc = new PDFDocument();
doc.pipe(createWriteStream('invoice.pdf'));
doc.font('NotoSansBengali-Regular.ttf').text('ক্ষুদ্র উদ্যোক্তার চালান');
doc.end();
```

### dompdf and Laravel

```sh
composer require jukto/dompdf
```

```php
<?php

use Dompdf\Dompdf;
use Jukto\Dompdf\Jukto;
use Jukto\Dompdf\JuktoCanvas;

require 'vendor/autoload.php';

Jukto::configure(['fonts' => ['Bangla' => __DIR__ . '/NotoSansBengali-Regular.ttf']]);

$dompdf = new Dompdf(['pdfBackend' => JuktoCanvas::class]);
$dompdf->loadHtml('<p style="font-family: Bangla">ক্ষুদ্র উদ্যোক্তার চালান</p>', 'UTF-8');
$dompdf->render();
file_put_contents('invoice.pdf', $dompdf->output());
```

This needs PHP's FFI extension and HarfBuzz (`apt install libharfbuzz0b
libharfbuzz-subset0`). On a website, PHP also needs `ffi.enable = true` in
`php.ini`. [The guide](https://iamaaasif.github.io/jukto/guide/dompdf) says when
not to do that, and how to use a small server instead.

Larger programs, from a Next.js receipt to a Laravel invoice, are in
[examples](examples).

## What is supported

| Library         | Versions            | Package                              |
| --------------- | ------------------- | ------------------------------------ |
| pdf-lib         | 1.17                | [`@jukto/pdf-lib`](packages/pdf-lib) |
| @cantoo/pdf-lib | 2.11                | [`@jukto/pdf-lib`](packages/pdf-lib) |
| jsPDF           | 4.2                 | [`@jukto/jspdf`](packages/jspdf)     |
| PDFKit          | 0.21                | [`@jukto/pdfkit`](packages/pdfkit)   |
| dompdf          | 3.1.1 and later 3.1 | [`jukto/dompdf`](php/dompdf)         |

Node 22 and later, Bun, Deno, Cloudflare Workers, current Chrome, Edge, Firefox
and Safari. PHP 8.1 to 8.6, with FFI or with [a small server](packages/server).

| Script             | Tested | Reviewed by a reader |
| ------------------ | ------ | -------------------- |
| Bangla             | Yes    | Yes                  |
| Devanagari (Hindi) | Yes    | Not yet              |
| Tamil              | Yes    | Not yet              |
| Arabic             | Yes    | Not yet              |
| Hebrew             | Yes    | Not yet              |
| Thai               | Yes    | Not yet              |
| Korean             | Yes    | Not yet              |
| Latin              | Yes    | Not yet              |

"Tested" means that every library's drawing is compared with an independent
text engine, and that three PDF readers copy the original text. "Reviewed"
means that a person who reads the script has checked the images. If you can
read one of them, [half an hour of your time](corpus/REVIEWERS.md) helps a lot.

[Known limits](https://iamaaasif.github.io/jukto/guide/support#known-limits)

## Contributing

Wrong output is the most useful thing to report: the text, the font and a
picture of what you expected. For code, start with
[CONTRIBUTING.md](CONTRIBUTING.md). Please report security problems
[privately](SECURITY.md).

## Name and licence

Jukto comes from যুক্তাক্ষর, joined letters. The code is under the
[MIT licence](LICENSE). It contains HarfBuzz and other free software; see
[the notices](THIRD_PARTY_NOTICES.md).
