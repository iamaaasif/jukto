# preload() and finalizeSync()

## Context

jsPDF writes its file synchronously: a plug-in cannot wait for the subsetting binary while fonts are written.

## Decision

`jukto.preload()` loads the binary ahead, and `document.finalizeSync()` then works without waiting. `applyJukto()` returns a promise that resolves when it is loaded. A document saved before that embeds whole fonts and says so in a warning.

## Alternatives

- Compiling synchronously: browsers forbid it on the main thread for files this big.

## Cost

A few more functions in the public API of core: `preload`, `finalizeSync`, `serializePdfValue`, `formatNumber`.
