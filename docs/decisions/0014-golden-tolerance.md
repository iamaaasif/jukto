# Every adapter against one golden image

## Context

The plan compares adapters with a golden and with each other.

## Decision

One golden image per case comes from poppler and `@jukto/pdf-lib`. Every adapter, also dompdf in both modes, may differ from it in less than 0.1 % of the pixels. pdf.js must draw the same shapes, and Skia, the engine of Chrome, draws the same text from the same fonts as an independent reference.

## Alternatives

- A golden per adapter: 300 more images, and differences between adapters would go unnoticed.

## Cost

The images depend on the poppler version. The container pins it.
