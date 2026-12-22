# Right-to-left text in visual order, without ActualText

## Context

Readers find Arabic and Hebrew by looking at the glyphs from left to right and reversing them. poppler and PDFium also reverse ActualText, as if it were visual, and so turn a correct one around.

## Decision

Lines with right-to-left runs get no ActualText. The text of a ligature is stored in visual order, because readers reverse its characters too. A letter and its marks form one composite glyph.

## Alternatives

- ActualText in logical order, as the specification asks: comes out reversed in poppler and PDFium.

## Cost

Lines that mix both directions are ordered by each reader's own rules, and readers differ. The corpus marks such lines and compares them without order. MuPDF leaves right-to-left lines in visual order, also in PDFs printed by Chrome.
