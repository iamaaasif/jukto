# Contributing

Thank you for helping. Reports of text that comes out wrong are as useful as
code: send the text, the font (name and version) and a picture of what you
expected.

## Setting up

You need Node 22 or newer, pnpm and, for the complete tests, Docker.

```sh
pnpm install
pnpm build        # copies the WebAssembly files and builds the packages
pnpm test         # tests that need tools you do not have are skipped
pnpm test:ci      # everything, in the container the CI uses
```

`pnpm test:php` tests the dompdf package in containers, `pnpm test:php 8.1 8.6`
in other versions of PHP.

| Command              | What it does                                                          |
| -------------------- | --------------------------------------------------------------------- |
| `pnpm lint`          | Checks style and common mistakes; `pnpm format` fixes them            |
| `pnpm typecheck`     | Checks types                                                          |
| `pnpm test:coverage` | Tests with the coverage limits                                        |
| `pnpm test:browsers` | Tests in Chromium, Firefox and WebKit                                 |
| `pnpm test:runtimes` | Tests in Bun, Deno and Cloudflare's workerd                           |
| `pnpm test:packages` | Installs the packed packages into an empty project                    |
| `pnpm test:fuzz`     | Random texts and damaged fonts; `FUZZ_RUNS=10` runs ten times as many |
| `pnpm bench`         | Measures speed against the stored baseline                            |
| `pnpm size`          | Checks the size of the bundles                                        |
| `pnpm test:examples` | Installs and runs the examples; `pnpm test:php-examples` the PHP ones |
| `pnpm docs:dev`      | Shows the documentation while you edit it                             |
| `pnpm test:docs`     | Uses the built documentation in three browsers                        |

## Where things are

`packages/core` holds everything about text, fonts and PDF. The other packages
connect it to one library each and stay small. `php/dompdf` is a port of the
PDF part of core to PHP; both must write the same bytes. `docs/decisions`
explains why things are the way they are. Please read it before changing how
text is written to PDFs: many obvious simplifications break copying in one of
the PDF readers.

## The corpus

`corpus/cases` lists texts with fonts and options. For every case the
repository stores what HarfBuzz returns, the PDF operators, the font objects
and a picture ("golden image"). To add a case:

1. Add it to a file in `corpus/cases`.
2. Run `pnpm corpus:update` and `pnpm golden:update`.
3. Look at the result with `pnpm golden:review`.

Golden images are approved by somebody who reads the script, never by the
person or program that produced them alone. If you can read a script that
`corpus/REVIEWERS.md` lists as not reviewed, reviewing it is a very welcome
contribution.

When a page no longer looks like its golden image, the tests leave three
pictures in `.golden-diff`: the page now, the golden image, and the difference
in red. On GitHub, download them from the failed run as `golden-differences`.

If a change makes stored files differ, explain why in the pull request.

## Pull requests

- One topic each, with tests.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org).
- Changes that users notice need a changeset: `pnpm changeset`.
- New dependencies need a permissive licence (MIT, BSD, Apache 2.0, ISC) and a
  note in `docs/decisions`. Fonts must be under the SIL Open Font License.
- Run `pnpm notices` when something bundled changes.
