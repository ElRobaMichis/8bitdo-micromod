# Releasing

A release starts with a git tag. GitHub Actions does the rest: it builds the engine, publishes it, and the installer offers it a few minutes later.

## Checklist

1. Set the new version in `firmware/Cargo.toml` and in `[workspace.package]` of the root `Cargo.toml`; a test checks that they match. The engine reports it to the configurator on its own.
2. In `CHANGELOG.md`, turn `Unreleased` into the new version and date, and add a new, empty `Unreleased`. That section becomes the release notes.
3. Try the build on a real controller with `python tools/micromod.py flash`.
4. Commit, then tag and push:

   ```sh
   git tag v1.1.0
   git push origin main v1.1.0
   ```

A version with a suffix, like `v1.1.0-beta.1`, is published as a pre-release. The installer marks it **Beta** and keeps recommending the latest stable version.

## What the workflow does

`release.yml`:

1. Checks that the tag matches `firmware/Cargo.toml` and that `CHANGELOG.md` has a section for it.
2. Runs `python tools/micromod.py package`. It downloads 8BitDo's firmware 1.05, checks its MD5, builds the engine and writes `micromod-<version>-engine.bin` plus `micromod-<version>.json`, the manifest with the hashes and the patches.
3. Runs the web tests against those files.
4. Creates the GitHub release with both files and `SHA256SUMS`.
5. Starts `pages.yml` on `main` to rebuild the website. The installer can't download release files from GitHub directly (browsers block it), so the site carries a copy of every release under `firmware/`, with an `index.json`.

Releases never contain 8BitDo's firmware: only MicroMod's engine and the instructions to patch 1.05.

## Withdrawing a release

Delete the release on GitHub, or turn it back into a draft, and run **Website** from the Actions tab. The installer stops offering it.

## One-time setup

For the first publish, or a fork. The workflows expect the default branch to be `main`.

- **Pages**: Settings → Pages → Source: **GitHub Actions**.
- **Wiki**: turn it on and create a first page by hand, since the workflow can't create the wiki. After that, `wiki.yml` replaces it with `docs/` on every change.
- **Discussions**: turn them on; the issue forms send questions there.
- **Private vulnerability reporting**: Settings → Security, so that `SECURITY.md` works.
- **Reported content**: Settings → Moderation options, so that reports under the Code of Conduct reach you.
- **Labels**: run **Labels** once from the Actions tab.
