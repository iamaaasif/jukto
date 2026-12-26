# Jukto

Bangla and other complex scripts in PDFs, drawn and copied correctly, for
**pdf-lib**, **jsPDF**, **PDFKit** and **dompdf**.

[![CI](https://github.com/iamaaasif/jukto/actions/workflows/ci.yml/badge.svg)](https://github.com/iamaaasif/jukto/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@jukto/core)](https://www.npmjs.com/package/@jukto/core)
[![size](https://img.shields.io/bundlejs/size/@jukto/core)](https://iamaaasif.github.io/jukto/guide/performance)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/iamaaasif/jukto/badge)](https://scorecard.dev/viewer/?uri=github.com/iamaaasif/jukto)
[![licence](https://img.shields.io/badge/licence-MIT-27348b)](LICENSE)

[বাংলায় পড়ুন](README.bn.md)

> **Not released yet.** The packages are not on npm or Packagist, so the install
> commands below do not work yet, and the documentation site is not online. Read
> [the guides in this repository](docs/guide) until then.

![The same invoice made by jsPDF alone, with loose letters, and by jsPDF with Jukto, with the letters joined](docs/public/before-after.png)

The code, the font and the text are the same on both sides. PDF libraries put
one letter after the other; Bangla needs them joined. Jukto does that with
HarfBuzz, the engine in Chrome and Firefox, and makes sure that the text can be
searched and copied afterwards.

[Playground](https://iamaaasif.github.io/jukto/playground) ·
[Documentation](https://iamaaasif.github.io/jukto/) ·
[Why your Bangla PDF is broken](https://iamaaasif.github.io/jukto/guide/why)

## Quick start

### pdf-lib

```sh
npm install pdf-lib @jukto/core @jukto/pdf-lib
```

<!-- snippet: readme-pdf-lib -->

```js
const jukto = await createJukto();
jukto.registerFont('Bangla', await readFile('NotoSansBengali-Regular.ttf'));
const text = attach(pdf, jukto);
text.drawText(page, 'ক্ষুদ্র উদ্যোক্তার চালান', { x: 50, y: 750, size: 24, font: 'Bangla' });
const bytes = await text.save();
```

### jsPDF

```sh
npm install jspdf @jukto/core @jukto/jspdf
```

<!-- snippet: readme-jspdf -->

```js
const jukto = await createJukto();
jukto.registerFont('Bangla', fontBytes);
await applyJukto(jsPDF, jukto);
const doc = new jsPDF().addJuktoFont('Bangla').setFont('Bangla');
doc.text('ক্ষুদ্র উদ্যোক্তার চালান', 20, 30);
```

### PDFKit

```sh
npm install pdfkit @jukto/core @jukto/pdfkit
```

<!-- snippet: readme-pdfkit -->

```js
await applyJukto(PDFDocument, await createJukto());
const doc = new PDFDocument();
doc.font('NotoSansBengali-Regular.ttf').text('ক্ষুদ্র উদ্যোক্তার চালান');
```

### dompdf and Laravel

```sh
composer require jukto/dompdf
```

<!-- snippet: readme-dompdf -->

```php
Jukto::configure(['fonts' => ['Bangla' => __DIR__ . '/NotoSansBengali-Regular.ttf']]);
$dompdf = new Dompdf(['pdfBackend' => JuktoCanvas::class]);
$dompdf->loadHtml('<p style="font-family: Bangla">ক্ষুদ্র উদ্যোক্তার চালান</p>', 'UTF-8');
```

Complete programs, from a Next.js receipt to a Laravel invoice, are in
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
