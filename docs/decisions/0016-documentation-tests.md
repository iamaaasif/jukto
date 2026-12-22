# Documentation that runs

## Context

The plan asks that every code block in the documentation is tested, and for a playground that works offline.

## Decision

`tests/docs-snippets.test.ts` runs every JavaScript block. A block that continues another one names its beginning in a comment, `<!-- snippet: pdf-lib -->`, which readers do not see. `tools/test-php-examples.sh` runs the PHP blocks, with a few stand-ins for WordPress functions. Commands are compared with the scripts and packages that exist. A block in a language without a test makes the test fail.

The playground compares jsPDF and pdf-lib. It draws both PDFs with pdf.js and shows what copying from them gives. `tools/test-docs.ts` uses it in three browsers and cuts the network after loading.

## Alternatives

- PDFKit in the playground: it runs in browsers with a large bundle, which would double the download for a library that is used on servers.
- A service worker for complete offline use: it would have to download all fonts, about 3 MB, for everybody.

## Cost

A font that was not chosen before the connection was lost cannot be loaded. The page says so and offers to try again.
