# যুক্ত (Jukto)

PDF-এ বাংলা ও অন্যান্য জটিল লিপি ঠিকভাবে দেখায় এবং ঠিকভাবে কপি হয়।
**pdf-lib**, **jsPDF**, **PDFKit** ও **dompdf**-এর জন্য।

[![CI](https://github.com/iamaaasif/jukto/actions/workflows/ci.yml/badge.svg)](https://github.com/iamaaasif/jukto/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@jukto/core)](https://www.npmjs.com/package/@jukto/core)
[![size](https://img.shields.io/bundlejs/size/@jukto/core)](https://iamaaasif.github.io/jukto/guide/performance)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/iamaaasif/jukto/badge)](https://scorecard.dev/viewer/?uri=github.com/iamaaasif/jukto)
[![licence](https://img.shields.io/badge/licence-MIT-27348b)](LICENSE)

[Read this in English](README.md)

> **এখনো প্রকাশিত হয়নি।** প্যাকেজগুলো এখনো npm বা Packagist-এ নেই, তাই নিচের
> ইনস্টল কমান্ডগুলো এখনো কাজ করবে না। ডকুমেন্টেশন সাইটও এখনো চালু হয়নি; ততদিন
> [এই রিপোজিটরির গাইডগুলো](docs/guide) পড়ুন (ইংরেজিতে)।

![একই চালান: বাঁয়ে শুধু jsPDF, অক্ষরগুলো ভাঙা; ডানে Jukto-সহ jsPDF, যুক্তাক্ষর ঠিক](docs/public/before-after.png)

দুই পাশের কোড, ফন্ট ও লেখা একই। PDF লাইব্রেরিগুলো অক্ষর একটার পর একটা বসায়,
কিন্তু বাংলায় অক্ষর জোড়া লাগে। Jukto সেই কাজটি করে HarfBuzz দিয়ে, যা Chrome ও
Firefox-ও ব্যবহার করে। PDF থেকে লেখা খোঁজা ও কপি করাও ঠিকভাবে কাজ করে।

[নিজে লিখে দেখুন](https://iamaaasif.github.io/jukto/playground) ·
[ডকুমেন্টেশন](https://iamaaasif.github.io/jukto/) ·
[PDF-এ বাংলা ভাঙে কেন](https://iamaaasif.github.io/jukto/guide/why) (ইংরেজিতে)

## শুরু করুন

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

### dompdf ও Laravel

```sh
composer require jukto/dompdf
```

<!-- snippet: readme-dompdf -->

```php
Jukto::configure(['fonts' => ['Bangla' => __DIR__ . '/NotoSansBengali-Regular.ttf']]);
$dompdf = new Dompdf(['pdfBackend' => JuktoCanvas::class]);
$dompdf->loadHtml('<p style="font-family: Bangla">ক্ষুদ্র উদ্যোক্তার চালান</p>', 'UTF-8');
```

Next.js-এর রসিদ থেকে Laravel-এর চালান পর্যন্ত সম্পূর্ণ প্রোগ্রাম আছে
[examples](examples) ফোল্ডারে।

## কী কী সমর্থিত

| লাইব্রেরি         | সংস্করণ                  | প্যাকেজ                                |
| --------------- | ----------------------- | ------------------------------------ |
| pdf-lib         | 1.17                    | [`@jukto/pdf-lib`](packages/pdf-lib) |
| @cantoo/pdf-lib | 2.11                    | [`@jukto/pdf-lib`](packages/pdf-lib) |
| jsPDF           | 4.2                     | [`@jukto/jspdf`](packages/jspdf)     |
| PDFKit          | 0.21                    | [`@jukto/pdfkit`](packages/pdfkit)   |
| dompdf          | 3.1.1 ও পরের 3.1 সংস্করণ | [`jukto/dompdf`](php/dompdf)         |

Node 22 ও পরের সংস্করণ, Bun, Deno, Cloudflare Workers এবং Chrome, Edge, Firefox
ও Safari-র বর্তমান সংস্করণ। PHP 8.1 থেকে 8.6, FFI দিয়ে অথবা
[ছোট একটি সার্ভার](packages/server) দিয়ে।

| লিপি            | পরীক্ষিত | পাঠক দেখে দিয়েছেন |
| --------------- | ------- | ---------------- |
| বাংলা             | হ্যাঁ      | হ্যাঁ               |
| দেবনাগরী (হিন্দি) | হ্যাঁ      | এখনো নয়          |
| তামিল            | হ্যাঁ      | এখনো নয়          |
| আরবি            | হ্যাঁ      | এখনো নয়          |
| হিব্রু            | হ্যাঁ      | এখনো নয়          |
| থাই              | হ্যাঁ      | এখনো নয়          |
| কোরীয়           | হ্যাঁ      | এখনো নয়          |
| লাতিন            | হ্যাঁ      | এখনো নয়          |

"পরীক্ষিত" মানে প্রতিটি লাইব্রেরির আঁকা লেখা আলাদা একটি টেক্সট ইঞ্জিনের সঙ্গে
মিলিয়ে দেখা হয়, এবং তিনটি PDF রিডার থেকে মূল লেখাটি হুবহু কপি হয়। "পাঠক দেখে
দিয়েছেন" মানে ওই লিপি পড়তে পারেন এমন একজন মানুষ ছবিগুলো যাচাই করেছেন। আপনি
এর কোনোটি পড়তে পারলে [আধা ঘণ্টা সময় দিন](corpus/REVIEWERS.md), অনেক উপকার হবে।

[জানা সীমাবদ্ধতা](https://iamaaasif.github.io/jukto/guide/support#known-limits) (ইংরেজিতে)

## অবদান রাখুন

সবচেয়ে কাজের হলো ভুল ফলাফলের খবর: লেখাটি, ফন্টের নাম, আর কেমন হওয়ার কথা ছিল
তার একটি ছবি পাঠান। কোড লিখতে চাইলে [CONTRIBUTING.md](CONTRIBUTING.md) দিয়ে
শুরু করুন। নিরাপত্তার সমস্যা প্রকাশ্যে না লিখে
[গোপনে জানান](SECURITY.md)।

## নাম ও লাইসেন্স

নামটি এসেছে যুক্তাক্ষর থেকে। কোড [MIT লাইসেন্সের](LICENSE) অধীনে। এর ভেতরে
HarfBuzz ও অন্যান্য মুক্ত সফটওয়্যার আছে; [তালিকা দেখুন](THIRD_PARTY_NOTICES.md)।
