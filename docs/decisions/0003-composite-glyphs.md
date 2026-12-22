# One glyph per syllable: composite glyphs carry the text

## Context

The plan gives the first glyph of a cluster the whole text and the others none. Readers disagree about glyphs without text: pdf.js prints the character code, MuPDF 1.23 prints U+FFFD, MuPDF 1.28 repeats text. pdf.js also ignores ActualText and adds spaces when positions jump back.

## Decision

For TrueType fonts every syllable that HarfBuzz builds from several glyphs becomes one new composite glyph, appended to the subset font. It has one CID, one width and one ToUnicode string, so there is nothing for a reader to misunderstand. Glyphs whose width differs from the font's (kerning) get a composite of their own as well, so that `W` always equals `hmtx`, which PDF/A demands.

## Alternatives

- The plan's rule: wrong in pdf.js and MuPDF.
- Empty ToUnicode strings: wrong in pdf.js and MuPDF.
- Invisible text over drawn outlines: doubles the text for some readers and loses the font.

## Cost

About 150 lines that write `glyf`, `loca` and `hmtx`, in TypeScript and in PHP, and 20 to 30 bytes per distinct syllable. CFF fonts cannot do this, see 0005.
