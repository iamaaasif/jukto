# dompdf: replace the PDF writer, not only the canvas

## Context

The plan overrides `text()` and `get_text_width()` of the canvas. dompdf also measures and draws through its `Cpdf` object, for example for page numbers, and needs font metrics files for every font.

## Decision

`JuktoCanvas` swaps its `Cpdf` for `JuktoCpdf`, a subclass that overrides `selectFont`, `addText`, `getTextWidth` and `output`. Fonts named in `Jukto::configure()` are always drawn by Jukto, also Latin text, so dompdf never parses them. In fonts that dompdf loaded itself (`@font-face`), Jukto draws the text that needs shaping; `takeOver: false` turns that off. Missing bold and italic files are replaced by the closest one that exists.

## Alternatives

- Overriding the canvas only: page numbers and some measurements miss it.
- Slanting and thickening missing styles: looks poor in Bangla.

## Cost

It depends on members of `Cpdf` that are not a documented API. A test checks that they exist, and the version range covers tested minor versions only. dompdf 3.1.0 cannot load a drawing class by name, so 3.1.1 is the oldest version.
