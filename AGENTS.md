# AGENTS.md

Instructions for coding agents working in this repo: the Graph Note Highlighting plugin for Obsidian (TypeScript, bundled with esbuild).

## Git workflow

- Never commit or push to `main`. Every change goes through a pull request, releases included (see Releases).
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

Every release is cut from a `chore/release-<version>` branch and merged through a PR like any other change. A release branch changes version numbers only. Anything else goes through its own PR first.

Releases are built by `.github/workflows/release.yml` when a tag is pushed. Tags are the bare version (`0.9.0`, no `v` prefix; `.npmrc` sets this). The workflow refuses a tag that doesn't match the version in `manifest.json` and `package.json`, or that points at a commit not on `main`.

1. Check out an up-to-date `main` with a clean working tree, and run the checks under "Before pushing".
2. If the release needs a newer Obsidian, raise `minAppVersion` in `manifest.json` in a PR before releasing.
3. Create the release branch and bump the version without tagging:
   ```
   git checkout -b chore/release-<version>
   npm version <version> --no-git-tag-version
   git add package.json package-lock.json manifest.json versions.json
   git commit -m "chore(release): <version>"
   ```
   `npm version` updates `package.json` and `package-lock.json`, and the `version` script updates `manifest.json` and `versions.json`.
4. Push the branch and open a PR titled `chore(release): <version>`. Wait for CI, then squash merge.
5. Tag the merged commit on `main`. Tag after the merge, because the squash merge creates a new commit:
   ```
   git checkout main && git pull
   git tag <version>
   git push origin <version>
   ```
6. The workflow creates a draft GitHub release with `main.js`, `manifest.json` and `styles.css`. Review it and publish.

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
