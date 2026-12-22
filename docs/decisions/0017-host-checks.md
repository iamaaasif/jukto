# Adapters check what the host writes, not its version

## Context

The plan asks each adapter to check the major version of its PDF library. PDFKit and pdf-lib do not say which version they are, and the parts the adapters rely on are private, so they can change in any version.

## Decision

The package manager checks versions through `peerDependencies`. At run time, `@jukto/jspdf` and `@jukto/pdfkit` look at the operators the host writes for a line of text. If they do not recognise them, they throw a `JuktoError` with the code `ENGINE` that names the host. A weekly workflow runs all tests with the newest version of each library.

## Alternatives

- Reading `package.json` of the host: not possible in a browser or a bundle.

## Cost

An unknown version fails with the first text, not with `applyJukto()`.
