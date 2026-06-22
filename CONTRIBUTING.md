# Contributing to mcp-shell

## Toolchain (read this first)

This repo pins an **exact npm version** so that `package-lock.json` is generated and
consumed by the same npm on every machine — your laptop, CI, and the Docker image
build. Mixing npm majors silently produces a lockfile that `npm ci` rejects in CI and
in the container build (the optional native-dependency subtree resolves differently
across npm versions).

| Tool | Version | Source of truth |
| --- | --- | --- |
| Node | `>=22` (Node 22 LTS recommended) | `package.json#engines.node`, `.nvmrc` |
| npm  | **`10.9.8`** (exact) | `package.json#packageManager` + `engines.npm` |

`node:22-bookworm-slim` (used by CI and the Dockerfile) ships npm `10.9.8`, so that is
the canonical version everything aligns to.

### One-time setup

```bash
# use Node 22 (nvm/fnm/mise all read .nvmrc)
nvm use            # or: fnm use / mise use

# pin npm to match the repo
npm install -g npm@10.9.8

npm ci             # clean, lockfile-exact install
```

`.npmrc` sets `engine-strict=true`. If your npm is not `10.9.8`, `npm install` and
`npm ci` **fail fast** with `EBADENGINE` instead of quietly rewriting the lockfile.
That error is the guardrail working — install the pinned npm and retry. (Global installs
and read-only commands like `npm view` are not blocked, so the bootstrap above always works.)

## Day-to-day

```bash
npm ci                  # install exactly what the lockfile says
npm run typecheck
npm run lint
npm run format          # or: npm run format:check
npm run test
npm run build
npm run lockfile:check  # = npm ci --dry-run; proves the lock installs under pinned npm
```

## Changing dependencies

Add/upgrade deps **under npm 10.9.8** (so the lockfile stays canonical). With the wrong
npm, `npm install` is blocked by `engine-strict` — that is intentional.

## Bumping the pinned npm (deliberate, one PR)

The npm version is single-sourced. To move it, change all three together and regenerate
the lockfile with the new npm in the **same** PR:

1. `package.json#packageManager` → `npm@<new>`
2. `package.json#engines.npm` → `<new>`
3. `npm install -g npm@<new>` then `npm install` to regenerate `package-lock.json`

CI parses the version from `packageManager`, installs that exact npm, asserts it matches
`engines.npm`, and runs `npm ci --dry-run` before installing — so a half-done bump fails CI.

## CI & merging

`main` is protected: a PR merges only when **`ci`** and **`validate-deploy-profiles`** are
green and the branch is up to date. CI runs typecheck, lint, format check, tests, and
build under the pinned npm. Keep history linear (the branch must be current before merge).
