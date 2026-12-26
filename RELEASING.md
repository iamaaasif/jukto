# Releasing

Publishing is automatic up to one point: the environment `release` waits for
the maintainer.

## Once, before the first release

Nothing in this list has been done by the workflows or by whoever wrote them.

1. **Names.** Check that the npm organisation `jukto` and the Packagist vendor
   `jukto` are still free, and create them. If they are taken, stop: the name
   is in every package.
2. **GitHub.** The name `jukto` belongs to somebody else there, so this
   repository is `iamaaasif/jukto`. Until the settings below are made, nothing
   can be published: `release.yml`, `docs.yml` and `scorecard.yml` only run in
   `jukto/jukto`. Then put the final address there, and choose the names in
   `docker.yml` (server image) and `php-split.yml` (an empty repository for the
   PHP package), which still use `jukto/`.
3. **Settings of the repository.**
   - Actions → General: allow GitHub Actions to create pull requests.
   - Environments: create `release`, with the maintainer as required reviewer
     and `main` as the only branch.
   - Pages: source "GitHub Actions".
   - Code security: private vulnerability reporting, secret scanning with push
     protection.
   - Rules for `main`: pull requests only, the check "All checks" has to pass,
     no force pushes. Rules for tags `v*`: no changes, no deletion.
   - `.github/CODEOWNERS`: put in the maintainer's name.
4. **PHP package.** Create a GitHub App with write access to the contents of
   the repository for the PHP package only. In the environment `release`, set the variable
   `SPLIT_APP_ID` and the secret `SPLIT_APP_KEY`. After the first release, add
   the repository on Packagist and turn on its webhook.
5. **npm.** Trusted publishing can only be set up for packages that exist.
   Publish `0.0.1` of each package by hand, with two-factor authentication:
   `pnpm build && pnpm -r --filter './packages/*' publish --no-provenance`,
   after setting that version. Then, on npmjs.com, add for each package the
   trusted publisher `iamaaasif/jukto`, workflow `release.yml`, environment
   `release`, and forbid publishing with tokens.

## Every release

1. Merge pull requests with their changesets. The pull request
   "Version packages" collects them.
2. Read its changelogs, then merge it. The release workflow starts its checks;
   if they do not show up, close the pull request and open it again.
3. Approve the environment `release`: once for npm, once for the PHP package
   and once for the server image.
4. Look at the release on GitHub, and install a package in an empty project.

If publishing stops halfway, start the failed job again. Versions that are on
npm already are skipped.

## Before 1.0

- Golden images approved by people who read the scripts
  (`corpus/REVIEWERS.md`), Bangla at least.
- The documents that `pnpm test:examples` makes, read by a person.
- An `.otf` document and one with several fonts opened in Adobe Acrobat, which
  the tests cannot do: look, copy, search.
- `0.9.0` used in real programs for some weeks.
