# Jukto implementation plan

Dec 22, 2026 · Asif

> Handoff bundle: this file plus the `spike/` folder next to it. Where the plan mentions the project's `jukto-test/spike` folder, use `./spike`.

## Context and goal

This plan is a complete brief for the Claude that will build Jukto. Read all of it before writing code; every fact in “Verified facts” was tested on Dec 22, 2026, and every later section builds on them.

**The problem.** Bangla (and Hindi, Tamil, Arabic, Thai, Khmer and other complex scripts) only displays correctly after _shaping_: a shaping engine reads the font’s OpenType rules and turns ক + ্ + ষ into the conjunct ক্ষ, moves ে and ি before their consonant, places reph and ya-phala, and positions marks. Browsers, Android and Word shape with HarfBuzz, so Bangla looks right on screen. The popular JavaScript and PHP PDF libraries either do not shape at all, shape partly, or shape correctly but write a broken text layer so copy, search and screen readers get scrambled Bangla.

**The goal.** Ship Jukto 1.0: a fast, small, well-tested open-source library that makes complex scripts render correctly _and_ extract correctly in PDFs made by pdf-lib, jsPDF, PDFKit and dompdf. It must be ready to publish on npm and Packagist, with docs, a live playground and a public test suite. Bangla is the first-class language; the design must be script-agnostic so other scripts work through the same code.

**Who it is for.** Developers in Bangladesh printing invoices, receipts, payslips, certificates, results and reports; and developers worldwide who print any complex script. The project owner is Asif, a senior full-stack engineer (PHP, WordPress, React, Node, infrastructure) in Dhaka. He values lightweight, fast and secure software.

**Name.** Jukto, from যুক্তাক্ষর (joined letters). On Dec 22, 2026 the npm names `jukto` and `@jukto/core` and the Packagist vendor `jukto` were free; recheck before publishing and stop if they are taken.

## Verified facts

Every library tested on Dec 22, 2026 fails on Bangla in at least one way, and a HarfBuzz spike proved the fix works. Test font: Noto Sans Bengali Regular. Test lines: বাংলাদেশ / ক্ষুদ্র উদ্যোক্তার চালান / হোসেন স্বাস্থ্য পরীক্ষা / মোট: ৳ ১,২৩৪. Text extraction was checked with poppler `pdftotext` and pdfjs-dist 6.5.438.

| Library (version, last release) | Drawing                                                  | Copied text                                 | Notes                                                                                                                             |
| ------------------------------- | -------------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| jsPDF 4.2.1 (Mar 2026)          | Broken: no conjuncts, ে after consonant, visible hasanta | Correct                                     | Writes one glyph per character                                                                                                    |
| pdf-lib 1.17.1 (May 2022)       | Partly broken: overlapping glyphs in উদ্যোক্তার and স্বাস্থ্য   | Wrong: বাংলােদশ                               | With @pdf-lib/fontkit 1.1.1 it crashes in Node (`regeneratorRuntime is not defined`) until regenerator-runtime is loaded globally |
| PDFKit 0.21.0 (Nov 2026)        | Correct (fontkit shaping)                                | Wrong: ে before consonant, stray characters | Only the text layer needs fixing                                                                                                  |
| dompdf 3.1.6 (Jul 2026)         | Broken, same as jsPDF                                    | n/a                                         | Has a custom backend hook (see PHP section)                                                                                       |
| mPDF 8.3.2 (Dec 2026)           | Crashed                                                  | n/a                                         | `GPOS Lookup Type 5, Format 3 not supported` when loading Noto Sans Bengali with `useOTL`                                         |

**HarfBuzz spike.** harfbuzzjs 1.6.4 shaped all four lines; the glyphs were written into a pdf-lib page through low-level objects (Type0 font, CIDFontType2, CIDToGIDMap stream, ToUnicode CMap, ActualText spans, `TJ` with adjustments and `Ts` for vertical mark offsets).

- Drawing: identical to a HarfBuzz reference rendering.
- Font subset with retained glyph IDs: 141,064 bytes down to 37,620 bytes for 39 glyphs.
- poppler `pdftotext`: exact match with the input.
- pdf.js: almost right, with two open problems: stray spaces inside three words (উদ্যোক্তা র, স্বা স্থ্য, পরী ক্ষা) and a `#` inside মোট. pdf.js ignores ActualText and reads only ToUnicode and positions.

**harfbuzzjs facts.** Version 1.x has a class API (`Blob`, `Face`, `Font`, `Buffer`, `shape`); `buffer.getGlyphInfos()` gives `codepoint` (the glyph ID) and `cluster`, and `getGlyphPositions()` gives advances and offsets in font units. `harfbuzz.wasm` is 444 KB (179 KB gzipped). Subsetting lives in a separate `harfbuzz-subset.wasm`, 684 KB (275 KB gzipped), with raw C exports only (`hb_subset_input_create_or_fail`, `hb_subset_input_glyph_set`, `hb_subset_input_set_flags`, `hb_subset_or_fail`, `malloc`, `free`, `hb_blob_*`, `hb_face_*`, `hb_set_add`) and no JavaScript wrapper. The retain-glyph-IDs flag is `0x2`. The build uses `HB_TINY`, so some HarfBuzz functions are compiled out.

**PHP facts.** PHP 8.3 FFI calling the system `libharfbuzz.so.0` (HarfBuzz 8.3.0) shaped ক্ষুদ্র into 4 glyphs correctly. PHP’s default `ffi.enable` is `preload`, which allows FFI in the CLI but not in PHP-FPM unless configured. Ubuntu ships `libharfbuzz-subset` as a separate package.

The spike scripts and output PDFs are in the project’s `jukto-test/spike` folder: `spike2.mjs` (the working pipeline), `make2.mjs` (jsPDF and PDFKit tests), `php-test.php` (dompdf, mPDF and FFI), `pdfjs-text.mjs` (pdf.js extraction). Use `spike2.mjs` as the starting reference for the PDF writer, not as production code.

## Scope of 1.0

Jukto 1.0 ships five packages and a docs site, all tested against the quality gates below; anything not listed here waits for 1.x.

| Package          | Registry             | Purpose                                                                                                       |
| ---------------- | -------------------- | ------------------------------------------------------------------------------------------------------------- |
| `@jukto/core`    | npm                  | Font registry, itemising, shaping, layout, glyph-set tracking, subsetting, and the library-neutral PDF writer |
| `@jukto/pdf-lib` | npm                  | Drop-in `drawText` and font embedding for pdf-lib                                                             |
| `@jukto/jspdf`   | npm                  | jsPDF plugin: `text()`, `getTextWidth()`, `splitTextToSize()` that shape                                      |
| `@jukto/pdfkit`  | npm                  | PDFKit integration: correct text layer, optional HarfBuzz drawing                                             |
| `@jukto/server`  | npm and Docker image | Small HTTP shaping and subsetting service for PHP hosts without FFI                                           |
| `jukto/dompdf`   | Packagist            | dompdf backend that shapes through FFI or `@jukto/server`                                                     |

**In scope for 1.0**

- Any script HarfBuzz supports, tested deeply for Bangla and with corpora for Devanagari (Hindi), Tamil, Arabic (right to left), Thai and Latin.
- TrueType (`glyf`) and CFF-based OpenType (`.otf`) fonts, single fonts and collections (`.ttc`, by index).
- Mixed-script lines with automatic font fallback (for example Bangla with Latin digits and an English brand name).
- Bidirectional text (Unicode Bidirectional Algorithm) for Arabic and Hebrew runs.
- Line wrapping that never breaks inside a syllable, alignment (left, centre, right) and justification.
- OpenType feature control (`liga`, `kern`, stylistic sets) and language tags.
- Correct text extraction: copy, search and screen readers return the original Unicode text.
- Font subsetting by glyph ID, so files stay small.
- Runtimes: every Node LTS line in active or maintenance support at release, Bun, Deno, evergreen browsers, Cloudflare Workers.
- PHP 8.1 and newer with dompdf 3.1 and newer.

**Out of scope for 1.0**

- Vertical text, colour and emoji fonts, variable-font axes other than the default instance.
- Tagged PDF and PDF/UA structure (ActualText is included; full tagging is not).
- An HTML-to-PDF renderer of our own.
- mPDF, TCPDF, ReportLab and other libraries (list them as 1.x candidates in the roadmap).
- A WordPress or WooCommerce plugin (a recipe in the docs is in scope; a plugin is not).

## Architecture and repository layout

All shaping and PDF knowledge lives in `@jukto/core`; adapters are thin and only connect core’s output to each library’s object model. This keeps one place to fix bugs and one test suite that proves correctness for every library.

The pipeline has two phases:

1. **Draw phase** (each `text()` call): itemise the string into runs by script, direction and font; shape each run with HarfBuzz; lay out lines; assign a PDF character ID (CID) to every glyph; emit content-stream operators; record every glyph used per font.
2. **Finalize phase** (once per document, before save): subset each font to the recorded glyphs, then build the font objects (Type0, CIDFontType2, font descriptor, widths, CIDToGIDMap, ToUnicode) and hand them to the adapter to register.

The PHP side reuses the same design: dompdf calls `text()` and `get_text_width()`, a PHP shaper returns glyph runs (FFI to libharfbuzz, or HTTP to `@jukto/server`), and a PHP port of the core PDF writer emits the objects into dompdf’s Cpdf.

```text
Text, fonts and options from the app
        |
        v
@jukto/core  (draw phase per text() call, then finalize once per document)
  Itemise ----> Shape -----> Lay out ----> CIDs and ops ----> Finalize
  script, bidi,  HarfBuzz     wrap, align   text map, TJ       subset, font objects
  font
        |
        v  operators and font resources
  @jukto/pdf-lib    @jukto/jspdf      @jukto/pdfkit         jukto/dompdf
  pdf-lib + fork    jsPDF 4.x plugin  text layer or full    FFI or @jukto/server
        |
        v
A PDF that draws and copies Bangla correctly
```

The dompdf adapter uses a PHP port of the core writer and a PHP shaper, but follows the same stages and produces the same operators.

```text
jukto/
├─ packages/
│  ├─ core/          @jukto/core (TypeScript)
│  │  ├─ src/wasm/       loading harfbuzz.wasm and harfbuzz-subset.wasm
│  │  ├─ src/fonts/      registry, metrics, cmap coverage, fallback
│  │  ├─ src/itemize/    script, bidi and font runs
│  │  ├─ src/shape/      HarfBuzz shaping and cache
│  │  ├─ src/layout/     measuring, line breaking, alignment
│  │  ├─ src/pdf/        CID allocation, operators, font objects, ToUnicode
│  │  └─ src/subset/     glyph-ID subsetting
│  ├─ pdf-lib/       @jukto/pdf-lib
│  ├─ jspdf/         @jukto/jspdf
│  ├─ pdfkit/        @jukto/pdfkit
│  └─ server/        @jukto/server (HTTP service + Dockerfile)
├─ php/
│  └─ dompdf/        jukto/dompdf (Composer package, own CI job)
├─ corpus/           test strings per script, golden PNGs, expected glyph runs
├─ fonts/            OFL-licensed test fonts with their licence files
├─ docs/             VitePress site and playground
├─ examples/         Next.js, Express, browser, Cloudflare Worker, Laravel, plain PHP
├─ tools/            corpus runner, golden approval, benchmark scripts
└─ .github/          workflows, issue templates, CODEOWNERS
```

The PHP package lives in the same repository for shared corpus and CI, and is published to Packagist from a read-only split repository (`jukto/dompdf`) by a split action, because Packagist expects `composer.json` at a repository root.

## @jukto/core: API and algorithms

The public API is small and stable; everything else is internal and may change. Write TypeScript in strict mode, ship ESM and CommonJS builds with `.d.ts` files, and keep zero runtime dependencies except `harfbuzzjs`, `bidi-js` and `linebreak` (all checked on Dec 22, 2026: harfbuzzjs 1.6.4, bidi-js 1.1.0, linebreak 2.2.0). Pin exact versions and review each upgrade against the corpus.

### Public API

```ts
export function createJukto(options?: JuktoOptions): Promise<Jukto>;

export interface JuktoOptions {
  wasm?: WasmSource; // URL, ArrayBuffer, WebAssembly.Module or 'inline'
  subsetWasm?: WasmSource; // loaded lazily on first finalize()
  cacheSize?: number; // shaped-run LRU entries, default 2048
  limits?: { maxFontBytes?: number; maxTextLength?: number };
}

export interface Jukto {
  registerFont(name: string, data: Uint8Array | ArrayBuffer, opts?: { index?: number; fallback?: boolean }): FontHandle;
  shape(text: string, opts: ShapeOptions): ShapedLine; // one line, no wrapping
  layout(text: string, opts: LayoutOptions): LayoutResult; // wrapping, alignment
  measure(text: string, opts: ShapeOptions): TextMetrics;
  createDocument(): JuktoDocument; // one per PDF
  dispose(): void;
}

export interface ShapeOptions {
  font: string | string[]; // primary font, then explicit fallbacks
  size: number; // points
  features?: Record<string, boolean | number>;
  language?: string; // BCP 47, e.g. 'bn', 'hi', 'ar'
  direction?: 'auto' | 'ltr' | 'rtl';
  letterSpacing?: number; // points, applied between clusters only
}

export interface LayoutOptions extends ShapeOptions {
  maxWidth?: number;
  align?: 'left' | 'center' | 'right' | 'justify' | 'start' | 'end';
  lineHeight?: number; // multiple of size, default from font metrics
}

export interface JuktoDocument {
  // Returns PDF operators for one block of text at (x, y) in PDF user space (origin bottom-left).
  drawText(
    text: string,
    x: number,
    y: number,
    opts: LayoutOptions & { fontKey: (font: FontHandle) => string },
  ): DrawResult;
  finalize(): Promise<PdfFontResource[]>; // subset + build objects for every font used
}
```

`DrawResult` carries the operator string, the fonts used and the measured box. `PdfFontResource` is library-neutral: the resource key, the subset font bytes, and plain dictionaries describing the Type0 font, CIDFont, descriptor, `W` array, CIDToGIDMap bytes and ToUnicode CMap text. Each adapter turns these into its own object model.

### Font registry

- Parse fonts once into HarfBuzz `Blob`, `Face` and `Font`; read `head`, `hhea`, `OS/2`, `post` and `name` with `face.referenceTable()` for units per em, bounding box, ascent, descent, cap height, italic angle, weight and PostScript name.
- Build a coverage set from `face.collectUnicodes()` for fallback.
- Reject files over `maxFontBytes` (default 30 MB) and fonts HarfBuzz cannot open, with a typed `JuktoFontError`.
- Check the font’s `OS/2.fsType`; refuse to embed fonts marked restricted-licence, and warn for preview-and-print only.

### Itemising

1. Split into paragraphs on hard line breaks.
2. Run the Unicode Bidirectional Algorithm (`bidi-js`) for paragraphs that contain right-to-left characters; otherwise skip it for speed.
3. Assign each character a Unicode script (generate a compact table from the Unicode Character Database `Scripts.txt` and `ScriptExtensions.txt` at build time; record the Unicode version). Common and Inherited characters (spaces, digits, punctuation, combining marks, ZWJ, ZWNJ) take the script of the surrounding run.
4. Choose a font per character: the first font in `opts.font` whose coverage includes it, then registered `fallback` fonts, else the primary font (it will draw `.notdef`, and `drawText` reports the missing code points in `DrawResult.missing`). Never split a grapheme cluster or a ZWJ/ZWNJ sequence across fonts.
5. Merge adjacent characters with the same font, script, direction and level into runs.

### Shaping

- One reusable HarfBuzz `Buffer` per Jukto instance; set script, direction and language explicitly from the itemiser instead of `guessSegmentProperties()`.
- Set the cluster level to monotone characters so cluster values stay increasing for left-to-right runs.
- Convert positions to points with `size / upem`.
- Cache shaped runs in an LRU keyed by text, font, size, features, language and direction.

### Layout

- Break opportunities from `linebreak` (UAX #14), then keep only those that fall on a HarfBuzz cluster boundary, so a syllable such as ক্ষু never splits.
- Greedy line filling by shaped width; a word longer than `maxWidth` breaks at the last cluster boundary that fits.
- Re-shape across a break only when the break changes context (HarfBuzz `unsafe-to-break` glyph flag); otherwise slice the shaped run.
- Justify by distributing extra space across inter-word spaces only; never stretch inside a Bangla cluster.
- Visual reordering of bidi levels happens per line after wrapping.

## PDF writing

Jukto writes its own font objects and text operators, so drawing and extraction are correct regardless of the host library. All numbers below follow ISO 32000 (PDF 1.7 and 2.0); check the spec section named in a comment beside each writer function.

### Font objects (one set per registered font per document)

- **Type0 font:** `Subtype /Type0`, `Encoding /Identity-H`, `DescendantFonts [cidFont]`, `ToUnicode` stream.
- **TrueType outlines:** `CIDFontType2` with `CIDSystemInfo (Adobe, Identity, 0)`, `FontFile2` holding the subset, and a `CIDToGIDMap` stream (2 bytes per CID, big-endian GID).
- **CFF outlines (.otf):** `CIDFontType0` with `FontFile3 /Subtype /OpenType`. A CIDToGIDMap is not allowed here, and CIDs act as glyph IDs for name-keyed CFF, so use the duplicate-resource strategy below instead of CID remapping.
- **Font descriptor:** values from `head`, `hhea`, `OS/2` and `post`, flags `Symbolic`, a six-letter subset tag derived from a hash of the glyph set (`ABCDEF+PostScriptName`).
- **Widths:** a compact `W` array (`firstCID [w1 w2 …]` ranges) in 1/1000 em.
- **Deterministic output:** no dates, stable ordering, stable tags, so the same input always gives the same bytes.

### Character IDs and the text map

PDF maps text through glyphs, but shaping breaks the one-character-to-one-glyph assumption (ligatures, reordered vowel signs, split vowels like ো into ে + া). The rules:

1. For each HarfBuzz cluster, the first glyph in visual order carries the cluster’s full logical text; the other glyphs in that cluster carry none.
2. Each unique (glyph ID, text, advance) triple gets its own CID. Including the advance makes `W` equal the shaped advance, which removes most `TJ` adjustments and the spurious spaces pdf.js inserted in the spike.
3. TrueType: CIDs map to glyph IDs through the CIDToGIDMap stream. CFF: when the same glyph ID needs two different texts, place the second use in a sibling Type0 resource that shares the same `FontFile3` stream but has its own ToUnicode.
4. Start a new font resource if a font passes 65,535 CIDs.
5. Wrap every drawn line in a marked-content span with `ActualText` set to the line’s logical text (UTF-16BE with BOM). Acrobat and poppler use it; pdf.js does not.

### Content operators

```text
/Span <</ActualText <FEFF…>>> BDC
BT
/F1 22 Tf  0 Tc 0 Tw 100 Tz 0 Ts
1 0 0 1 x y Tm
[<0007> <0012> -12.5 <001F>] TJ     % CIDs; numbers only where needed
2.4 Ts [<0020>] TJ 0 Ts              % vertical mark offset
ET
EMC
```

- Always reset `Tc`, `Tw`, `Tz` and `Ts` inside the block, because the host library may have changed them.
- Horizontal offset before glyph _i_: `adjust = (currentX − targetX) × 1000 / size`, where `targetX = penX + xOffset`; after the glyph, `currentX = targetX + W(cid) × size / 1000`; then `penX += xAdvance`.
- Vertical offsets use `Ts`, reset to 0 after the glyph.
- Right-to-left runs arrive from HarfBuzz in visual order, so they are written left to right; ActualText stays in logical order.
- Text colour, rendering mode and clipping come from the host library’s graphics state; do not set them.

### Subsetting

- Use `harfbuzz-subset.wasm` through its raw exports with flags `RETAIN_GIDS (0x2)` and `NO_HINTING (0x1)`, adding every recorded glyph ID plus glyph 0. Load it only in `finalize()`, so pages that draw nothing never pay for it.
- Write a 40-line typed wrapper with explicit `malloc`/`free` and a `try/finally` around every allocation; test it for leaks by subsetting 1,000 times and checking that `memory.buffer.byteLength` stops growing.
- Offer `subset: false` for users who want the smallest JavaScript bundle; it embeds the whole font.
- If a later harfbuzzjs release adds a JavaScript subset API, switch to it behind the same internal interface.

### Open problem: pdf.js text extraction (must be solved or documented before 1.0)

The spike’s text layer was exact in poppler but not in pdf.js (spaces inside three words, a `#` in মোট). Try these in order and keep the first that makes every corpus line exact in poppler, MuPDF and pdf.js:

1. Rule 2 above (advance in the CID key) to remove most adjustments.
2. Map continuation glyphs to an empty ToUnicode string (`<>`) instead of leaving them unmapped (unmapped gave the `#`).
3. Emit one `TJ` per cluster and avoid negative adjustments larger than a quarter em between clusters.
4. If pdf.js still fails, open an issue upstream at mozilla/pdf.js with a minimal file, offer a pull request that honours ActualText in `getTextContent`, and list the limitation in the docs. poppler and MuPDF exactness remain release blockers; pdf.js is a blocker only if a fix in Jukto exists.

## JavaScript adapters

Each adapter is under about 400 lines: it maps options, registers core’s objects in the host library and hooks the host’s save step to call `finalize()`. Declare the host library as a peer dependency with a tested version range, and fail with a clear error on an untested major version.

### @jukto/pdf-lib

Supports pdf-lib 1.17.x and the maintained fork `@cantoo/pdf-lib` (2.11.1 on Dec 22, 2026); test both. pdf-lib’s last release was May 2022, so do not depend on upstream fixes.

```ts
import { PDFDocument, rgb } from 'pdf-lib';
import { createJukto } from '@jukto/core';
import { attach } from '@jukto/pdf-lib';

const jukto = await createJukto();
jukto.registerFont('Noto Sans Bengali', bengaliBytes);
jukto.registerFont('Inter', latinBytes, { fallback: true });

const pdf = await PDFDocument.create();
const jk = attach(pdf, jukto);
const page = pdf.addPage();
jk.drawText(page, 'ক্ষুদ্র উদ্যোক্তার চালান #123', {
  x: 50,
  y: 700,
  size: 14,
  font: 'Noto Sans Bengali',
  color: rgb(0, 0, 0),
  maxWidth: 300,
});
const bytes = await jk.save(); // finalize() + pdf.save()
```

- Reserve a font reference with `context.nextRef()` on first use, put it in the page’s font dictionary, and fill it with `context.assign()` in `save()`.
- Append operators through a registered content stream; support `color`, `opacity` (an ExtGState), `rotate` and `lineHeight`.
- Also export `measureText` and `layoutText` that mirror core.
- Never require `@pdf-lib/fontkit`; Jukto replaces it for complex scripts.

### @jukto/jspdf

Supports jsPDF ^4.2. jsPDF publishes plugin events (checked in 4.2.1): `addFont`, `putFont`, `putResources`, `postPutResources`, `preProcessText`, `postProcessText` and others. Model the font writing on jsPDF’s own Unicode TrueType module, which writes Identity-H fonts in the `putFont` event.

```ts
import { jsPDF } from 'jspdf';
import { applyJukto } from '@jukto/jspdf';

applyJukto(jsPDF, jukto); // patches the prototype once
const doc = new jsPDF();
doc.addJuktoFont('Noto Sans Bengali'); // a font registered in jukto
doc.setFont('Noto Sans Bengali');
doc.text('হোসেন স্বাস্থ্য পরীক্ষা', 20, 30, { maxWidth: 170, align: 'justify' });
```

- When the current font is a Jukto font, `text()`, `getTextWidth()`, `getStringUnitWidth()` and `splitTextToSize()` use core; otherwise they fall through untouched.
- Respect jsPDF units, the current text colour, `angle`, `align`, `baseline`, `lineHeightFactor` and `renderingMode`.
- Call `finalize()` in `putResources` (before fonts are written), and write the objects in `putFont`.
- Test `output()`, `save()` in the browser, and `jsPDF.html()` pages that call `text()` internally.

### @jukto/pdfkit

PDFKit 0.21 already draws Bangla correctly through fontkit; only its text layer is wrong. Offer two modes:

- **Text layer only (default):** keep PDFKit’s drawing and add correct extraction by wrapping each `text()` call in an ActualText span, plus a fixed ToUnicode CMap built from fontkit’s glyph runs. This is the smallest change for existing users.
- **Full Jukto drawing:** `doc.juktoText()` draws with HarfBuzz through core, for users who want identical output across all libraries or need features fontkit lacks.

Register font objects with `doc.ref()` and the current page’s font dictionary; finalize by wrapping `doc.end()`. Support PDFKit’s `width`, `align`, `lineGap`, `continued` and `features` options.

## PHP: jukto/dompdf and @jukto/server

dompdf can load a custom drawing backend without a fork, so Jukto plugs in as a backend class. In dompdf 3.1.6, `CanvasFactory::get_instance()` accepts the backend option as a fully qualified class name, but checks it with `class_exists($backend, false)`, which does not autoload. The class must already be loaded, so `Jukto::configure()` loads it explicitly; cover this with a test.

```php
use Dompdf\Dompdf;
use Dompdf\Options;
use Jukto\Dompdf\Jukto;
use Jukto\Dompdf\JuktoCanvas;

Jukto::configure([
    'shaper' => 'auto',                         // 'ffi', 'http' or 'auto'
    'server' => 'http://127.0.0.1:8787',       // used when FFI is unavailable
    'fonts'  => ['Noto Sans Bengali' => __DIR__ . '/fonts/NotoSansBengali-Regular.ttf'],
]);

$options = new Options();
$options->setPdfBackend(JuktoCanvas::class);
$dompdf = new Dompdf($options);
$dompdf->loadHtml('<p style="font-family: \'Noto Sans Bengali\'">মোট: ৳ ১,২৩৪</p>');
$dompdf->render();
```

### JuktoCanvas

- Extends `Dompdf\Adapter\CPDF` and overrides `text()` and `get_text_width()`, so dompdf’s own line breaking measures shaped widths.
- Text in a font not registered with Jukto, or with only Latin characters in a Latin font, falls through to the parent methods unchanged.
- dompdf’s `Cpdf` keeps `addContent()` private but `$objects` public; subclass `Dompdf\Cpdf` as `JuktoCpdf`, swap it into the adapter after construction, and append content and font objects through the subclass. Verify these member visibilities against the installed dompdf version in a test, so a dompdf upgrade fails loudly rather than silently.
- dompdf’s built-in subsetter works by characters, not glyph IDs, so ligature glyphs would be dropped. Jukto fonts must bypass it and use Jukto’s glyph-ID subsetting.

### PHP shapers

- **FfiShaper:** calls the system `libharfbuzz` through PHP FFI (verified working with HarfBuzz 8.3.0 on PHP 8.3). Needs `ffi.enable=true` for PHP-FPM; subsets through `libharfbuzz-subset` when present, otherwise embeds the full font and logs a notice.
- **HttpShaper:** calls `@jukto/server`; uploads each font once by SHA-256, then sends only the hash. Timeouts, retries with backoff, and a clear exception when the server is unreachable.
- **auto:** FFI if usable, else HTTP if configured, else a `JuktoConfigurationException` that explains both options.
- A pure-PHP shaper is out of scope for 1.0; note it as a 1.x idea for shared hosting.

### PHP PDF writer

Port core’s `src/pdf` module to PHP: CID allocation, `W` arrays, CIDToGIDMap, ToUnicode, ActualText spans and `TJ` building. Both ports must produce identical operator strings for every corpus case; the corpus stores expected operators as JSON that both test suites read.

### @jukto/server

- Plain `node:http`, no framework. Endpoints: `POST /v1/fonts` (store a font, return its SHA-256), `POST /v1/shape` (batch of strings, returns glyph runs), `POST /v1/subset` (font hash and glyph IDs, returns font bytes), `GET /healthz`.
- Binds to 127.0.0.1 by default; optional bearer token; body size, font count and request rate limits; fonts held in a memory LRU only.
- Docker image: non-root user, minimal base image, health check, published to GitHub Container Registry with an SBOM.
- Also usable from any other language, which gives Python and Go users a path before native ports exist.

## Testing and quality gates

A release is allowed only when every gate below passes in CI on the release commit; “fully tested” means these gates, not a coverage number alone.

### Test corpus

- **Bangla:** every two- and three-consonant conjunct the test fonts support (generate the list from the fonts’ GSUB coverage), reph (র্ক), ra-phala (ক্র), ya-phala (ক্য), ZWJ and ZWNJ forms (র‍্যা), khanda ta (ৎ), chandrabindu, ো and ৌ split vowels, Bangla digits and ৳, mixed Bangla and English, and real paragraphs (an invoice, a school result, a lab report, a news article).
- **Other scripts:** Hindi, Tamil, Arabic (with digits and mixed English), Thai, and Latin with kerning and ligatures.
- **Fonts (all SIL Open Font Licence, committed with licence files):** Noto Sans Bengali, Noto Serif Bengali, Hind Siliguri, Tiro Bangla, Baloo Da 2, Noto Sans Devanagari, Noto Sans Tamil, Noto Naskh Arabic, Noto Sans Thai, Inter, and one CFF-based `.otf` font. Popular Bangladeshi fonts such as SolaimanLipi and Kalpurush are tested locally only unless their licences allow redistribution.
- Each case stores the input text, the expected HarfBuzz glyph run (JSON), the expected PDF operators (JSON) and an approved golden PNG.

### Test layers

| Layer               | Tool                                                               | Gate                                                                                                    |
| ------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Unit                | Vitest                                                             | Core 90% line and branch coverage; `src/pdf` and `src/subset` 100% branch coverage                      |
| Shaping conformance | Stored glyph runs                                                  | harfbuzzjs output equals stored runs; regenerate only through a reviewed script                         |
| Writer conformance  | Stored operators                                                   | JavaScript and PHP writers produce identical operators for every case                                   |
| Golden rendering    | poppler `pdftoppm` and pdf.js with `@napi-rs/canvas`, `pixelmatch` | Every adapter within tolerance of the approved golden; all adapters match each other                    |
| Text extraction     | `pdftotext`, pdf.js `getTextContent`, MuPDF `mutool`               | Exact match with input for poppler and MuPDF; pdf.js per the open-problem rule                          |
| PDF validity        | `qpdf --check`, `mutool clean`                                     | No errors or warnings                                                                                   |
| Fuzzing             | fast-check                                                         | 10,000 random strings per script and 1,000 corrupted fonts: no crash, no invalid PDF, typed errors only |
| Memory              | Custom script                                                      | WebAssembly memory stops growing over 1,000 documents                                                   |
| Runtimes            | Vitest browser mode with Playwright; Bun; Deno; workerd            | Full suite green on Chromium, Firefox, WebKit, Node LTS lines, Bun, Deno, Workers                       |
| PHP                 | PHPUnit, PHPStan level 8                                           | PHP 8.1 to the newest release, FFI and HTTP modes, dompdf 3.1 and newest                                |
| Performance         | tinybench, size-limit                                              | Baselines recorded at 0.1; fail on more than 20% slower or more than 5% larger                          |
| Real documents      | `examples/`                                                        | Invoice, certificate, exam result and Arabic receipt reviewed by a native reader before 1.0             |

### Golden approval

Goldens are approved by a person who reads the script, never by the implementing Claude alone. `pnpm golden:review` builds an HTML page that shows the reference rendering, each adapter’s rendering and the diff; `pnpm golden:approve <case>` accepts a change. Asif reviews Bangla; for other scripts, record who reviewed each set in `corpus/REVIEWERS.md`, and mark unreviewed sets as such in the docs.

### CI environment

Run rendering and extraction tests in a pinned container image (poppler, qpdf, MuPDF, fonts) so pixel results do not drift with runner updates; rebuild the image on purpose and re-approve goldens when tool versions change.

## Docs, playground and examples

The docs are part of the product: most stars come from people who understand the problem in ten seconds and copy a working example in one minute.

### README (English, with a full Bangla translation in `README.bn.md`)

1. One-line pitch, then a before-and-after image of the same Bangla invoice from jsPDF and from Jukto.
2. A five-line quick start for pdf-lib and jsPDF, and a three-line one for dompdf.
3. A support table: libraries, runtimes, scripts with their review status.
4. Links to docs, playground, the “why your Bangla PDF is broken” explainer and contributing.
5. Badges: CI, npm version, bundle size, licence, OpenSSF Scorecard.

### Docs site (VitePress on GitHub Pages)

- Getting started per library, API reference generated with TypeDoc, font guide (licences, `fsType`, choosing Bangla fonts), troubleshooting (missing glyphs, FFI setup, server setup), performance and bundle-size guide, security notes, and a migration guide from `@pdf-lib/fontkit` and from jsPDF’s plain `addFont`.
- The explainer article: how shaping works, why PDFs break, with the Verified facts table and images. It doubles as the launch post.

### Playground

A static page that runs Jukto fully in the browser: type text, pick a script sample and a font, choose a library, download the PDF, and see a side-by-side with the library’s default output. No server, no tracking, no storage of what people type.

### Examples (each one runs in CI)

- Node + pdf-lib invoice in Bangla with a table and totals in ৳.
- Browser + jsPDF certificate with a Bangla name.
- Next.js route handler returning a Bangla receipt.
- Cloudflare Worker returning a PDF.
- Express + PDFKit report with correct copy and search.
- Laravel with `barryvdh/laravel-dompdf` and Jukto, FFI mode and server mode.
- Plain PHP dompdf example and a WooCommerce invoice recipe in the docs.

## CI, release and publishing

Everything up to the final publish is automated; the publish itself waits for Asif.

### Tooling (versions current on Dec 22, 2026; recheck at start)

- pnpm workspaces, TypeScript strict, tsup 9 for builds, Vitest 5, Playwright, Biome for lint and format, Changesets 3 for versions and changelogs, TypeDoc, VitePress, size-limit, fast-check, pixelmatch.
- PHP: Composer, PHPUnit, PHPStan level 8, PHP-CS-Fixer (PSR-12).

### GitHub Actions workflows

- **ci.yml** on every push and pull request: lint, types, unit, conformance, golden, extraction, validity, runtime matrix, PHP matrix, size and benchmark checks.
- **fuzz.yml** nightly with a longer fuzz budget; opens an issue on failure.
- **release.yml** on merges to `main`: Changesets opens a “Version packages” pull request; merging it builds, tags and publishes. Keep this workflow behind a GitHub environment named `release` with Asif as the required reviewer, so nothing reaches npm without his approval.
- **docs.yml** deploys docs and playground to GitHub Pages.
- **php-split.yml** mirrors `php/dompdf` to the `jukto/dompdf` split repository on tags; Packagist updates from that repository’s webhook.
- **docker.yml** builds and pushes `@jukto/server` images to GitHub Container Registry on tags.

### Supply chain and security

- npm publishing through trusted publishing (OIDC) with provenance; no long-lived npm token in secrets.
- Pin GitHub Actions by commit SHA; Dependabot for actions, npm and Composer; CodeQL; OpenSSF Scorecard.
- Signed tags, `SECURITY.md` with a private disclosure address Asif chooses, and an SBOM attached to each GitHub release.
- Treat fonts and text as untrusted input: size limits, WebAssembly sandboxing, typed errors, no `eval`, no network access in core.

### Versioning

Semantic versioning across all packages, released together while below 1.0. Pre-1.0 releases: 0.1 (core + pdf-lib), 0.2 (+ jsPDF), 0.3 (+ PDFKit), 0.4 (+ server and dompdf), 0.9 release candidate, 1.0 after the API freeze and native-reader review.

## Milestones and definition of done

Work through the milestones in order; each one ends with its exit check passing in CI and a short report to Asif. Do not start a milestone while the previous one’s exit check fails.

1. **M0 Foundation.** Monorepo, tooling, CI skeleton, pinned CI container, corpus format, test fonts with licences, `CONTRIBUTING.md`, code of conduct, `SECURITY.md`. _Exit:_ CI green on an empty package set; corpus loader tested.
2. **M1 Core shaping.** Font registry, itemiser with script table and fallback, HarfBuzz shaping with cache, layout and wrapping, bidi. _Exit:_ shaping conformance passes for every corpus case; unit coverage gates met.
3. **M2 PDF writer and pdf-lib.** CID allocation, font objects, operators, subsetting wrapper, `finalize()`, `@jukto/pdf-lib`. Solve or document the pdf.js open problem here. _Exit:_ golden, extraction and validity gates pass for pdf-lib and `@cantoo/pdf-lib`; release 0.1 as a pre-release once Asif approves.
4. **M3 jsPDF.** `@jukto/jspdf` with `text`, widths, `splitTextToSize`, units, alignment and the `html()` path. _Exit:_ all gates pass for jsPDF; adapters render identically; 0.2.
5. **M4 PDFKit.** Text-layer mode and full mode. _Exit:_ extraction gate passes in text-layer mode, all gates in full mode; 0.3.
6. **M5 Server and dompdf.** `@jukto/server`, Docker image, `jukto/dompdf` with FFI and HTTP shapers, PHP writer port. _Exit:_ PHP matrix green; PHP and JavaScript writers produce identical operators; Laravel example runs in CI; 0.4.
7. **M6 Docs and playground.** README in two languages, docs site, explainer, playground, all examples in CI. _Exit:_ every docs code block is tested by a docs-snippet test; playground works offline in the three browser engines.
8. **M7 Hardening.** Fuzzing budget raised, memory and performance baselines, security review of the server, API review and freeze, deprecations removed. _Exit:_ 0.9 release candidate; no open bug labelled `blocker`.
9. **M8 1.0.** Native-reader review of the Bangla goldens and the real-document examples, final changelog. _Exit:_ Asif approves the release environment; 1.0 published.

### Definition of done for 1.0

- [ ] All quality gates in “Testing and quality gates” pass on the release commit.
- [ ] Every public API has TypeDoc comments and a docs page with a working example.
- [ ] Bangla goldens and the four real-document examples approved by Asif.
- [ ] README and README.bn.md complete, with before-and-after images generated from the corpus.
- [ ] Package names confirmed free and reserved by Asif; licence (MIT) and third-party notices (HarfBuzz, fonts) present.
- [ ] Trusted publishing, provenance, signed tags and SBOM working on a pre-release.
- [ ] `SECURITY.md`, `CONTRIBUTING.md`, code of conduct, issue and pull request templates, and at least 15 issues labelled `good first issue` ready for launch.
- [ ] Open problems either solved or listed in the docs with linked upstream issues.
- [ ] Asif has approved the publish in the `release` environment.

## Risks and open problems

| Risk                                               | Effect                                                | Plan                                                                                                                                           |
| -------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| pdf.js text extraction stays imperfect             | Copy and search wrong in Firefox and many web viewers | Work through the ordered fixes in “PDF writing”; if still failing, upstream issue and pull request to pdf.js, and document it                  |
| jsPDF internal APIs change in a minor release      | Plugin breaks                                         | Narrow peer range, a CI job against jsPDF’s latest release weekly, use only published events where possible                                    |
| harfbuzzjs `HB_TINY` build lacks a needed function | Missing feature                                       | Check needs in M1; if blocked, build a custom HarfBuzz WebAssembly with Emscripten in-repo and document the build                              |
| Bundle size (179 KB + 275 KB gzipped WebAssembly)  | Slower pages in browsers                              | Lazy subset loading, `subset: false` option, size budgets in CI                                                                                |
| CFF fonts and duplicate resources                  | Larger files, edge-case bugs                          | Dedicated corpus cases with one `.otf` font; test in Acrobat manually before 1.0                                                               |
| PHP hosts without FFI                              | dompdf users on shared hosting cannot use FFI mode    | Server mode; document a 1.x pure-PHP shaper as a goal                                                                                          |
| dompdf internals change                            | Backend breaks                                        | Visibility checks in tests; peer range pinned to tested minors                                                                                 |
| Font licences                                      | Legal risk when bundling fonts                        | Only commit SIL OFL fonts; never bundle fonts in published packages; check `fsType`                                                            |
| Golden images need a native reader                 | Wrong goldens hide bugs                               | Human approval step; Asif for Bangla; recruit reviewers for other scripts before marking them supported                                        |

## Working rules for the implementing Claude

These rules keep the work safe, reviewable and in Asif’s hands.

1. **Read first.** Read this whole plan and the spike files before writing code. Re-run `spike2.mjs` to confirm the environment reproduces the verified facts.
2. **Recheck versions.** Library versions here are from Dec 22, 2026. At the start, check the latest releases of jsPDF, pdf-lib, `@cantoo/pdf-lib`, PDFKit, dompdf, harfbuzzjs and the tooling, and note any change that affects the plan in `docs/decisions/`.
3. **Record decisions.** Write a short decision record (context, decision, alternatives) for every choice this plan leaves open or that you change.
4. **Small pull requests.** One topic per pull request, with tests in the same pull request, conventional commit messages and a changeset for user-visible changes.
5. **Tests before claims.** Never mark a milestone done without the exit check passing in CI. Never edit a golden or stored expectation to make a test pass without a stated reason and Asif’s approval for goldens.
6. **Nothing public without Asif.** Do not create the GitHub organisation, reserve package names, publish to npm, Packagist or the container registry, post anywhere, or open issues and pull requests on other projects (jsPDF, dompdf, pdf.js, harfbuzzjs). Prepare these and ask Asif first.
7. **No secrets in the repo.** Use GitHub environments and trusted publishing; never commit tokens, keys or personal data.
8. **Licences.** Only add dependencies with MIT, BSD, Apache-2.0, ISC or similarly permissive licences, and fonts under SIL OFL. Keep `THIRD_PARTY_NOTICES.md` current.
9. **Lightweight, fast and secure.** Prefer the standard library over a dependency; justify every new runtime dependency in a decision record; keep the size budgets.
10. **Report in plain words.** At the end of each milestone, send Asif what works, what does not, the test results, and any decision he needs to make.

## References

- [HarfBuzz](https://github.com/harfbuzz/harfbuzz) and [harfbuzzjs](https://github.com/harfbuzz/harfbuzzjs) (README checked in version 1.6.4)
- [jsPDF issue 2778: custom font not rendered properly](https://github.com/parallax/jsPDF/issues/2778)
- [dompdf issue 2619: support complex text layout](https://github.com/dompdf/dompdf/issues/2619)
- [dompdf issue 2627: Bangla font break problem](https://www.github.com/dompdf/dompdf/issues/2627)
- [react-pdf issue 3310: Bangla font issue](https://github.com/diegomura/react-pdf/issues/3310)
- [W3C Bengali gap analysis](https://www.w3.org/TR/2023/DNOTE-beng-gap-20231004)
- ISO 32000-2 (PDF 2.0): sections on Type0 fonts, CIDFonts, ToUnicode CMaps, marked content and ActualText
- Unicode Standard Annex #9 (bidi), #14 (line breaking), #24 (scripts) and #29 (text segmentation)
- Microsoft OpenType specification: “Developing OpenType Fonts for Bengali Script”
- Spike files in the project’s `jukto-test/spike` folder, and the earlier comparison in `jukto-test`
