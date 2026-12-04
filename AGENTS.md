# AGENTS.md

Instructions for coding agents working in this repo: the Graph Note Highlighting plugin for Obsidian (TypeScript, bundled with esbuild).

## Git workflow

- Never commit or push to `main`, except release commits (see Releases). Every other change goes through a pull request.
- Start every change on a new branch from an up-to-date `main`:
  ```
  git checkout main && git pull
  git checkout -b <type>/<short-description>
  ```
- Branch prefixes: `feat/`, `fix/`, `chore/`, `refactor/`, `docs/`, `test/`. Use lowercase and hyphens, e.g. `fix/stale-link-gradient`.
- One focused change per branch. If you find an unrelated problem, note it in the PR description instead of fixing it in the same branch.
- Open a pull request into `main` when the work is ready. PRs are squash merged, so the PR title becomes the commit on `main`.

## Commits and PR titles

Use Conventional Commits for PR titles:

```
<type>(<optional scope>): <imperative summary>
```

Scopes follow the source files: `main`, `patches`, `opacity`, `tabs`, `settings`, `types`, plus `ci` and `release`.

Examples: `feat(settings): add a fade curve option`, `fix(patches): restore arrow tint after highlighting`.

Commit messages on the branch can be informal. The PR title is what lands on `main`.

PR descriptions should state what changed, why, and how it was tested.

## Before pushing

Run these and fix any failures:

```
npm ci
npm run lint
npm run build
```

`npm run build` type checks with `tsc` and then writes the production `main.js`. There is no automated test suite yet.

CI (`.github/workflows/lint.yml`) runs `npm run build` and `npm run lint` on Node 20, 22 and 24, and must pass before merge. Don't push a branch you know fails them.

## Testing in Obsidian

The plugin patches undocumented Obsidian graph internals (PixiJS node, link and renderer prototypes), so a clean build doesn't prove it works. Check behaviour changes in a vault:

- Work from a clone inside a test vault's `.obsidian/plugins/graph-note-highlighting/` folder. `npm run dev` watches the source and rebuilds `main.js` in place; reload the plugin after each build.
- Check the global graph and a local graph, with notes open, with no notes open, and after toggling the setting you changed.
- Note the Obsidian version you tested against in the PR description.

## Releases

Releases are cut directly on `main`; this is the only exception to the no-commits-to-`main` rule. A release commit changes version numbers only. Anything else goes through a PR first.

Releases are built by `.github/workflows/release.yml` when a tag is pushed. Tags are the bare version (`0.9.0`, no `v` prefix; `.npmrc` sets this).

1. Check out an up-to-date `main` with a clean working tree, and run the checks under "Before pushing".
2. If the release needs a newer Obsidian, raise `minAppVersion` in `manifest.json` in a PR before releasing.
3. Run `npm version <patch|minor|major> -m "Release %s"`. This updates `package.json`, `package-lock.json`, `manifest.json` and `versions.json`, commits them as `Release <version>`, and tags the commit.
4. Push the commit and the tag: `git push origin main <version>`.

## Size of changes

- **Small features and bug fixes:** one branch, one PR. Aim to keep a branch open for a day or two at most.
- **Large features:** split into a series of small PRs that each merge to `main` on their own. Each PR must leave `main` working and releasable.
- **Settings changes:** a renamed or removed setting needs a migration in `loadSettings` (`src/main.ts`) so saved `data.json` files keep working.
- **Bug fixes:** add steps to reproduce to the PR, and confirm they no longer reproduce in Obsidian.
- **Urgent fixes:** same flow. Keep the change minimal.

## Don't

- Rewrite history on `main` or force-push to shared branches.
- Mix formatting or refactoring changes with behaviour changes in one PR.
- Commit `main.js` or `data.json`. Both are gitignored: `main.js` ships as a release asset, and `data.json` holds a user's settings.
- Commit secrets, `.env` files or credentials.
