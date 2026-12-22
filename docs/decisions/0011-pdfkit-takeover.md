# PDFKit: Jukto draws PDFKit's fonts

## Context

The plan keeps PDFKit's drawing and only repairs its text layer. That layer cannot be exact in pdf.js or MuPDF, because the glyphs of a syllable stay separate (0003).

## Decision

After `applyJukto(doc)`, text in fonts that PDFKit opened is drawn by Jukto. It looks the same, which a test checks pixel by pixel, and copies correctly. `takeOver: false` limits Jukto to its own fonts. `doc.juktoText()` lays text out with core.

PDFKit still breaks the lines, so Jukto helps it in two places. The adapter follows the lines through the text to give each the direction of its paragraph. When PDFKit cuts a word that is too wide, it measures shorter and shorter beginnings; one that ends inside a syllable is reported as wide as the whole syllable, so PDFKit never stops there.

Fonts that PDFKit opens are registered under a name made from their content. When no open document uses them, 32 MB of them are kept for later ones.

## Alternatives

- Text layer only, as planned: correct in poppler, wrong in pdf.js and MuPDF.

## Cost

PDFKit's form fields still use PDFKit's own fonts.
