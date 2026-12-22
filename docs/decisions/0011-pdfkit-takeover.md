# PDFKit: Jukto draws PDFKit's fonts

## Context

The plan keeps PDFKit's drawing and only repairs its text layer. That layer cannot be exact in pdf.js or MuPDF, because the glyphs of a syllable stay separate (0003).

## Decision

After `applyJukto(doc)`, text in fonts that PDFKit opened is drawn by Jukto. It looks the same, which a test checks pixel by pixel, and copies correctly. `takeOver: false` limits Jukto to its own fonts. `doc.juktoText()` lays text out with core.

## Alternatives

- Text layer only, as planned: correct in poppler, wrong in pdf.js and MuPDF.

## Cost

PDFKit's form fields still use PDFKit's own fonts.
