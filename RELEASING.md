# Releasing

Publishing is automatic up to one point: the environment `release` waits for
the maintainer.

## Once, before the first release

1. **Names.** Done on 2026-12-26: the npm organisation `jukto` belongs to the
   maintainer. The Packagist vendor `jukto` was still free on that day; the
   first package reserves it.
2. **Settings of the repository.** Made on 2026-12-26:
   - Actions → General: GitHub Actions may create pull requests.
   - Environments: `release`, with the maintainer as required reviewer and
     `main` as the only branch.
   - Pages: source "GitHub Actions".
   - Code security: private vulnerability reporting, secret scanning with push
     protection.
   - Rules for `main`: pull requests only, the check "All checks" has to pass,
     no force pushes. Rules for tags `v*`: no changes, no deletion.
3. **A repository for the PHP package.** Packagist wants the package at the top
   of a repository, so `release.yml` copies `php/dompdf` to
   `iamaaasif/jukto-dompdf`, with a key that can write there and nowhere else:

   ```sh
   gh repo create iamaaasif/jukto-dompdf --public --description "Read-only copy of php/dompdf in iamaaasif/jukto"
   key="$(mktemp -d)/key"
   ssh-keygen -q -t ed25519 -N "" -C "release.yml of iamaaasif/jukto" -f "$key"
   gh repo deploy-key add "$key.pub" --repo iamaaasif/jukto-dompdf --title release.yml --allow-write
   gh secret set SPLIT_DEPLOY_KEY --repo iamaaasif/jukto --env release < "$key"
   rm "$key" "$key.pub"
   ```

4. **npm.** npm links a package to a workflow only when the package exists, and
   the link expires unless the workflow publishes **within two days**. So wait
   until the pull request "Version packages" is green. Then publish `0.0.1` and
   make the links, with two-factor authentication on for the npm account:

   ```sh
   npm login
   bash tools/first-publish.sh
   ```

   npm opens the browser to confirm. Choose there not to be asked again for
   five minutes. If something fails, run the script again.
5. Go on with "Every release" on the same day.
6. **After the first release.**
   - Submit `https://github.com/iamaaasif/jukto-dompdf` on packagist.org, and
     let Packagist update by itself (its GitHub hook).
   - Make the server image public: GitHub → Packages → `jukto-server` →
     Package settings → Change visibility.
   - Take the note "Not released yet" out of `README.md` and `README.bn.md`.

## Every release

1. Merge pull requests with their changesets. The pull request
   "Version packages" collects them.
2. Read its changelogs, then merge it when "All checks" is green. The release
   workflow starts these checks (`version-checks.yml`); if they do not show up,
   close the pull request and open it again.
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
