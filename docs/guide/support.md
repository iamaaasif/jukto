# Scripts, limits, roadmap

## Scripts

Jukto passes every script to HarfBuzz, so none is excluded. The ones below are
in the test corpus: drawings are compared with an independent text engine, and
the text is read back by three PDF readers.

"Reviewed" means that somebody who reads the script has looked at the images.
Until then, we know that the output matches the other engine, not that a
reader finds nothing odd.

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

Can you read one of them? A review takes about half an hour:
[how to review](https://github.com/iamaaasif/jukto/blob/main/corpus/REVIEWERS.md).

## Libraries and runtimes

| Library         | Versions            |
| --------------- | ------------------- |
| pdf-lib         | 1.17                |
| @cantoo/pdf-lib | 2.11                |
| jsPDF           | 4.2                 |
| PDFKit          | 0.21                |
| dompdf          | 3.1.1 and later 3.1 |

Node 22 and later, Bun, Deno, Cloudflare Workers, and current Chrome, Edge,
Firefox and Safari. PHP 8.1 to 8.6, 64 bit.

## Known limits

- **Vertical text** is not supported.
- **Colour fonts** are drawn in one colour.
- **MuPDF** copies right-to-left lines in the order they are drawn, also from
  PDFs made by Chrome.
- **Lines that mix directions**, such as Arabic with English words, are copied
  in an order that depends on the reader.
- **pdf.js** adds a space after text in an `.otf` font when text in another
  font follows directly. Use the `.ttf` version of the font.
- **Form fields** in jsPDF and PDFKit use the fonts of these libraries.
- **Tagged PDF** (PDF/UA) and PDF/A are not checked.

## Roadmap

For versions after 1.0, in no fixed order:

- a shaper written in PHP, for hosts with neither FFI nor a server
- mPDF and TCPDF
- ReportLab for Python
- vertical text
- PDF/UA tagging in the adapters
