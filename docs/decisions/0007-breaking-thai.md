# Intl.Segmenter finds words in Thai, Lao, Khmer and Burmese

## Context

These scripts have no spaces between words. UAX #14, and so `linebreak`, leaves them to a dictionary.

## Decision

Text in these scripts is broken with `Intl.Segmenter`, which all supported runtimes have. Without it, a line breaks between syllables only when a word is too long.

## Alternatives

- Shipping dictionaries: several hundred kilobytes for everybody.

## Cost

Break positions depend on the ICU version of the runtime. dompdf breaks lines itself and does not use this.
