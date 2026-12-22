# Bundle bidi-js and linebreak; no runtime dependencies

## Context

The plan allows three runtime dependencies. `linebreak` 2 is published as an ES module only, which breaks CommonJS users, and every dependency is one more package to trust at install time.

## Decision

`bidi-js`, `linebreak` and the small packages below it are bundled into `@jukto/core` with exact versions. Installing Jukto installs nothing else. `tools/notices.mjs` writes their licences into the package and fails when the bundle holds something it does not know.

## Alternatives

- Ordinary dependencies: updates reach users without a Jukto release, but so does everything else.

## Cost

Security fixes in these packages need a Jukto release. Dependabot watches them.
