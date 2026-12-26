# Decisions

Why Jukto works the way it does, and where it differs from the
[implementation plan](../JUKTO_IMPLEMENTATION_PLAN.md).

| No.                                               | Decision                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------- |
| [0001](0001-harfbuzz-raw-exports.md)              | Call HarfBuzz through its raw WebAssembly exports                         |
| [0002](0002-bundled-dependencies.md)              | Bundle bidi-js and linebreak; no runtime dependencies                     |
| [0003](0003-composite-glyphs.md)                  | One glyph per syllable: composite glyphs carry the text                   |
| [0004](0004-right-to-left-text.md)                | Right-to-left text in visual order, without ActualText                    |
| [0005](0005-cff-fonts.md)                         | CFF fonts go in as a bare CFF table, with sibling font resources          |
| [0006](0006-shape-cache-key.md)                   | Shaped runs are cached in font units, without the size                    |
| [0007](0007-breaking-thai.md)                     | Intl.Segmenter finds words in Thai, Lao, Khmer and Burmese                |
| [0008](0008-letter-spacing.md)                    | Letter spacing between syllables, never inside, and not in joined scripts |
| [0009](0009-synchronous-finalize.md)              | preload() and finalizeSync()                                              |
| [0010](0010-jspdf-font-resources.md)              | jsPDF: extra font resources go through the first font                     |
| [0011](0011-pdfkit-takeover.md)                   | PDFKit: Jukto draws PDFKit's fonts                                        |
| [0012](0012-server-defaults.md)                   | The server is closed by default                                           |
| [0013](0013-dompdf-integration.md)                | dompdf: replace the PDF writer, not only the canvas                       |
| [0014](0014-golden-tolerance.md)                  | Every adapter against one golden image                                    |
| [0015](0015-one-first-release.md)                 | One first release with everything, 0.1.0                                  |
| [0016](0016-documentation-tests.md)               | Documentation that runs, and what the playground compares                 |
| [0017](0017-host-checks.md)                       | Adapters check what the host writes, not its version                      |
| [0018](0018-releasing-from-a-personal-account.md) | Releasing from a personal account                                         |
