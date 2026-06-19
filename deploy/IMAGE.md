# Image distribution

The default deployment artifact is a public, digest-pinned GHCR image:

```text
ghcr.io/<org>/mcp-shell@sha256:<digest>
```

Public GHCR keeps the artifact neutral: teammates can pull without an AWS account, cross-account
registry access, or shared registry credentials. Profiles consume the image only through the logical
`image_ref` input.

## Published image path

The repository publishes on version tags through `.github/workflows/image-publish.yml`.

- Trigger: push tag `v*.*.*`.
- Registry: `ghcr.io`.
- Auth: `GITHUB_TOKEN` with `packages:write`.
- Platforms: `linux/amd64` and `linux/arm64`.
- Output: image digest written to the job summary.

Set the GHCR package visibility to public once in GitHub if the package is private after the first
publish. Operators should deploy the digest form from the job summary, not a mutable tag.

## Shipped-adapter default

Use the published image directly:

```text
image_ref=ghcr.io/<org>/mcp-shell@sha256:<digest>
```

This path is for teammates using an adapter already baked into the published image.

## BYO adapter image

If you write your own adapter, build and publish your own image, then override `image_ref`.

### BYO GHCR

```bash
IMAGE=ghcr.io/<owner>/mcp-shell
docker buildx build \
  --platform linux/amd64,linux/arm64 \
  --tag "$IMAGE:vX.Y.Z" \
  --push .
docker buildx imagetools inspect "$IMAGE:vX.Y.Z"
```

Deploy the digest from the inspect output:

```text
image_ref=ghcr.io/<owner>/mcp-shell@sha256:<digest>
```

### BYO private ECR

```bash
AWS_REGION=us-west-2
AWS_ACCOUNT_ID=123456789012
REPO=mcp-shell
IMAGE="$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com/$REPO"

aws ecr create-repository --repository-name "$REPO"
aws ecr get-login-password --region "$AWS_REGION" \
  | docker login --username AWS --password-stdin "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com"
docker buildx build \
  --platform linux/amd64,linux/arm64 \
  --tag "$IMAGE:vX.Y.Z" \
  --push .
docker buildx imagetools inspect "$IMAGE:vX.Y.Z"
```

Deploy the ECR digest form:

```text
image_ref=123456789012.dkr.ecr.us-west-2.amazonaws.com/mcp-shell@sha256:<digest>
```

## Profile defaults and overrides

- `deploy/ecs-fargate/`: default `image_ref` points at the public GHCR digest; override in
  `terraform.tfvars`.
- `deploy/k8s/`: default `image_ref` points at the public GHCR digest; override in values.
- `deploy/compose/`: default `image_ref` points at the public GHCR digest; override in `.env`.

All profiles should keep the same public input name, `image_ref`, even if their native implementation
splits the registry, repository, tag, or digest internally.
