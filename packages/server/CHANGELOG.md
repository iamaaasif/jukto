# @jukto/server

## 0.1.1

### Patch Changes

- 8144ac4: A damaged TrueType font could take up to 4 GB of memory when it was embedded
  whole. It is now refused. The same is fixed in `jukto/dompdf`.
- Updated dependencies [8144ac4]
  - @jukto/core@0.1.1

## 0.1.0

### Minor Changes

- 2321110: First release. Bangla and other complex scripts in PDFs made with pdf-lib,
  jsPDF, PDFKit and dompdf: joined letters, correct positions, and text that can
  be searched and copied.

### Patch Changes

- Updated dependencies [2321110]
  - @jukto/core@0.1.0
