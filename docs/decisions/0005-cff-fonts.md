# CFF fonts go in as a bare CFF table, with sibling font resources

## Context

PDF has no composite glyphs for CFF, and the character ID is the glyph ID. The plan embeds the whole OpenType file (`FontFile3 /OpenType`). poppler and PDFium, both built on FreeType, then drew the wrong glyphs for CID-keyed fonts.

## Decision

Only the `CFF ` table is embedded, as `FontFile3 /CIDFontType0C`. A glyph that needs a second text gets it in a sibling font resource that shares the font file (`/F1_1`).

## Alternatives

- `FontFile3 /OpenType`: wrong glyphs for CID-keyed fonts in two of four readers.
- Converting outlines to TrueType: changes the shapes and needs a converter.

## Cost

With `.otf` fonts, copying is exact in poppler and pdf.js, apart from a space pdf.js can add where the font changes in the middle of a line. MuPDF adds spaces inside syllables. The font guide recommends the `.ttf` version of a font.
