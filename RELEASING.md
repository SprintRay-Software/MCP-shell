# Releasing mcp-shell

The upstream repo has two automated surfaces:

- **`ci.yml`** — runs on every PR and push to `main`: `npm ci → typecheck → lint →
  format:check → test → build`. This is the merge gate.
- **`image-publish.yml`** — runs on a `vX.Y.Z` tag: re-runs `ci` (via `workflow_call`),
  then builds and publishes a multi-arch, digest-pinned image to GHCR.

No upstream workflow touches AWS or tenant secrets. Deploying to an account is a
**downstream** concern — see `deploy/` and `deploy/ecs-fargate/CD.md`.

## Versioning

The version source of truth is `package.json` `version` (semver). The publish tag MUST equal
`v` + that version, and the tagged commit MUST be on `origin/main` — `image-publish.yml`
enforces all three (semver shape, tag == package.json, commit on main) before building.

## Cut a release

1. **Bump the version on a branch** (no tag yet):
   ```sh
   npm version patch --no-git-tag-version   # or minor / major
   git switch -c release/vX.Y.Z
   git commit -am "chore(release): vX.Y.Z"
   ```
2. **Open a PR to `main`.** `ci` must pass; merge it.
3. **Tag from green `origin/main`:**
   ```sh
   git fetch origin main --tags
   git tag -a vX.Y.Z origin/main -m "vX.Y.Z"
   git push origin vX.Y.Z
   ```
4. `image-publish.yml` runs, re-verifies `ci`, and prints the published digest in the job
   summary:
   ```
   ghcr.io/<owner>/<repo>@sha256:...
   ```
5. **Consume the digest, not the tag.** Set each deployment's `image_ref` to the
   `@sha256:` digest form (immutable, auditable).

## Branch protection (documented setting — not enforced from the repo)

Configure on `main` in repo settings (or via `gh api`):

- Require a pull request before merging; require **1** approval.
- Require status checks to pass and branches to be up to date. Required checks:
  - `ci`
  - `validate-deploy-profiles` (the aggregate job — stable name across path-filtered runs)
- Require linear history; block force-pushes and branch deletion.
- Optional: require conversation resolution.

Example (adjust org/repo and review the JSON before applying):

```sh
REPO="$(gh repo view --json nameWithOwner -q .nameWithOwner)"
gh api -X PUT "repos/$REPO/branches/main/protection" \
  --input branch-protection.json
```

where `branch-protection.json` sets `required_status_checks.checks` to `ci` and
`validate-deploy-profiles`, `required_pull_request_reviews.required_approving_review_count: 1`,
`required_linear_history: true`, and `allow_force_pushes: false`.

## Dependencies

`.github/dependabot.yml` opens weekly PRs for npm (grouped minor/patch) and GitHub Actions.
Each Dependabot PR is gated by `ci` like any other.
