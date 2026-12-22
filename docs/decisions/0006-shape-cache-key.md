# Shaped runs are cached in font units, without the size

## Context

The plan's cache key includes the size, and positions are stored in points.

## Decision

Positions stay in font units and the key leaves the size out. The same word in a heading and in a table is shaped once.

The cache is limited by the number of texts and by their glyphs, 64 per text on average. Long paragraphs would otherwise fill the memory of a server: 2,048 of them took 330 MB.

## Alternatives

- The plan's key: fewer hits, and rounding differs from size to size.

## Cost

Font-size dependent features (`opsz`, hinting) are not applied. PDF viewers scale outlines anyway.
