# Releasing from a personal account

## Context

The plan has a GitHub organisation `jukto`. That name belongs to somebody else since 2018. The packages on npm and Packagist can still be called `@jukto/...` and `jukto/dompdf`.

A rehearsal of the release also showed that checks started with `workflow_dispatch` do not count for the rules of `main`, although the pull request "Version packages" depended on that.

## Decision

- The repository is `iamaaasif/jukto`, the server image `ghcr.io/iamaaasif/jukto-server`, and the copy for Packagist `iamaaasif/jukto-dompdf`.
- `version-checks.yml` runs all checks for "Version packages" and reports them as the commit status "All checks", which counts.
- A deploy key writes the copy for Packagist, instead of a GitHub App. It reaches that one repository only and takes a minute to make.
- `tools/first-publish.sh` publishes `0.0.1` and links the packages to `release.yml`, because npm needs a person for both.

## Alternatives

- An organisation with another name, such as `jukto-pdf`: possible later. GitHub forwards the old addresses, but the links on npm have to be made again.
- A GitHub App for the copy: its tokens last an hour, but its own key is as permanent as a deploy key, and it takes more steps to set up.
- A personal access token for "Version packages", so that GitHub starts the checks itself: a permanent secret with far more rights.

## Cost

The deploy key does not expire. It is a secret of the environment `release`, which only runs for `main` and after an approval. If it leaks, somebody could change the copy, not this repository.
