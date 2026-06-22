# Image distribution

The image is built from this repo's Dockerfile. The primary handoff path is:

1. Clone this repo.
2. Build the image from source.
3. Push it to your own registry, usually ECR on AWS.
4. Set each deploy profile's `image_ref` to that digest.

`image_ref` is the only image input consumed by the deploy profiles. Same-account ECR is the
AWS-native default because ECS can pull without extra registry credentials.

## Build from source to private ECR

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

## Alternative: build from source to GHCR

Use this when your downstream repo already uses GitHub Packages and your deploy target can pull it.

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

## Optional upstream pre-built artifact

The upstream repository can publish a pre-built image on version tags through
`.github/workflows/image-publish.yml`. This is a convenience artifact, not the handoff path for a
teammate deploying into their own AWS account.

- Trigger: push tag `v*.*.*`.
- Registry: `ghcr.io`.
- Auth: `GITHUB_TOKEN` with `packages:write`.
- Platforms: `linux/amd64` and `linux/arm64`.
- Output: image digest written to the job summary.
- Extras: signature, SBOM, and provenance from the publish workflow.

GHCR packages are private by default unless the maintainer makes them public. Consumers who want this
artifact must either have the package made public or configure a `read:packages` PAT. Do not make this
the required downstream deployment path.

If consuming the optional upstream image, deploy the digest form from the job summary:

```text
image_ref=ghcr.io/<org>/mcp-shell@sha256:<digest>
```

## Profile image input

- `deploy/ecs-fargate/` requires `image_ref` in Terraform tfvars.
- `deploy/k8s/` requires `image_ref` in values; the shipped chart placeholder is
  `<your-registry>/mcp-shell@sha256:<digest>`.
- `deploy/compose/` requires `image_ref` in `.env`.

There is no working default image. Set `image_ref` to your own registry digest unless you have
explicitly chosen and can access the optional upstream GHCR artifact.
