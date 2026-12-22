# One first release with everything, 0.1.0

## Context

The plan has a release for each milestone: 0.1 with pdf-lib, 0.2 with jsPDF, 0.3 with PDFKit, 0.4 with the server and dompdf. All of them were finished before anything could be published.

## Decision

All packages start together at 0.1.0. Changesets keeps their versions equal. Release commits are made through GitHub's API, which signs them. All checks run again for the commit that is published. Publishing uses npm's trusted publishing, in an environment that waits for the maintainer.

Until 1.0, `@jukto/core` is a peer dependency with a caret range, so an adapter accepts patches of the same minor version only.

## Alternatives

- Four releases one after the other: more work for users and no more information for us.
- A tag that the maintainer signs by hand starts the release: safer against a stolen GitHub account, but easy to get wrong. The approval does the same job.

## Cost

The first `0.0.1` of each package has to be published by hand, because npm sets up trusted publishing only for packages that exist.
