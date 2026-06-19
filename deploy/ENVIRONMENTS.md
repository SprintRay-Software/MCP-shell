# Environment model

This deployment layer defaults to one environment. A consumer can run only one ECS stack, one Helm
release, or one compose host and never create dev/prod overlays.

Multi-env is opt-in and additive. When a consumer wants dev and prod, they add explicit per-env
overlays for the selected profile. The app image and the logical input contract stay the same across
profiles.

## Logical inputs and runtime envs

All profiles use the logical inputs from `deploy/README.md`:

- `image_ref`
- `service_name`
- `hostname`
- `tls_cert`
- `auth0_issuer`
- `auth0_audience`
- `auth0_jwks_url`
- `public_base_url`
- `require_auth`
- `aws_region`

Profiles map those inputs to Terraform variables, Helm values, or compose `.env` entries. The app
receives:

| Logical input | Runtime env |
|---|---|
| `service_name` | `MCP_SHELL_SERVICE_NAME` |
| `auth0_issuer` | `MCP_SHELL_AUTH_ISSUER` |
| `auth0_audience` | `MCP_SHELL_AUTH_AUDIENCE` |
| `auth0_jwks_url` | `MCP_SHELL_JWKS_URL` |
| `public_base_url` | `MCP_SHELL_PUBLIC_BASE_URL` |
| `require_auth` | `MCP_SHELL_REQUIRE_AUTH` |

## No Terraform workspaces

Use explicit overlays, not Terraform workspaces.

For ECS, environment selection should be visible in command arguments, CI logs, PR diffs, and state
paths:

```sh
terraform init -backend-config=environments/dev.backend.hcl
terraform plan -var-file=environments/dev.tfvars
```

Workspaces hide environment selection in mutable CLI state. That makes audits easier to misread and
weakens the intended isolation model: one visible state key, one role boundary, and one zero-diff
check per environment.

## Single-env default

Start here unless dev/prod is required:

| Profile | Default config |
|---|---|
| ECS Fargate | `deploy/ecs-fargate/backend.hcl.example` copied to `backend.hcl`, plus `terraform.tfvars` |
| Kubernetes | `deploy/k8s/values.yaml` copied or overridden for one release |
| Compose | `deploy/compose/.env.example` copied to `.env` on one host |

## Multi-env overlays

When multi-env is enabled, keep each environment explicit:

| Profile | Multi-env config |
|---|---|
| ECS Fargate | `deploy/ecs-fargate/environments/<env>.backend.hcl` and `<env>.tfvars` |
| Kubernetes | `deploy/k8s/environments/values-<env>.yaml`, with release and namespace `mcp-shell-<env>` |
| Compose | `.env.<env>` on a separate host, copied from a tracked `env.<env>.example` |

The tracked profile examples are inert templates. A downstream consumer copies them into their repo
or account and fills their own values.

## 1-env -> 2-env upgrade

1. Pin one `image_ref` digest from the upstream image publish flow or from the consumer's own image
   build.
2. Create isolated identity per environment: separate Auth0 applications and API audiences when
   possible; at minimum, never reuse the same `auth0_audience` across dev and prod.
3. ECS: copy the single `terraform.tfvars` into `environments/dev.tfvars` and
   `environments/prod.tfvars`; copy backend config into `dev.backend.hcl` and
   `prod.backend.hcl`; change `service_name`, `hostname`, `tls_cert`, Auth0 values,
   `public_base_url`, and backend `key` per environment.
4. Kubernetes: copy the one values file into `environments/values-dev.yaml` and
   `environments/values-prod.yaml`; deploy as releases and namespaces `mcp-shell-dev` and
   `mcp-shell-prod`.
5. Compose: create `.env.dev` on the dev host and `.env.prod` on the prod host. Do not run dev and
   prod on the same host with the default compose profile because it binds one loopback port and one
   Caddy site.
6. Promote by copying only the same `image_ref` digest forward. Do not copy hostnames, Auth0
   audiences, state keys, namespaces, or AWS role ARNs between environments.

## Promotion rule

Promotion means the same `image_ref` digest runs in the next environment.

Never rebuild for prod after dev validation. Never promote by copying an entire env file or tfvars
file. Copy only the digest and keep every environment-owned value isolated:

- `hostname`
- `public_base_url`
- `tls_cert`
- `auth0_issuer`
- `auth0_audience`
- `auth0_jwks_url`
- Terraform backend `key`
- Kubernetes namespace and release
- GitHub OIDC role ARN

## Identity isolation

Each environment should have its own Auth0 application and API audience. This keeps callbacks,
allowed origins, token audiences, and audit ownership separate.

The logical identity inputs are:

- `auth0_issuer`
- `auth0_audience`
- `auth0_jwks_url`

Those map to `MCP_SHELL_AUTH_ISSUER`, `MCP_SHELL_AUTH_AUDIENCE`, and `MCP_SHELL_JWKS_URL` at
runtime.

## Conventions

| Concern | ECS Fargate | Kubernetes | Compose |
|---|---|---|---|
| Default config | `backend.hcl` + `terraform.tfvars` | one values file | `.env` |
| Multi-env config | `environments/<env>.backend.hcl` + `environments/<env>.tfvars` | `environments/values-<env>.yaml` | `.env.<env>` on the target host |
| Isolation boundary | S3 state key + per-env AWS OIDC roles/account boundary | namespace + Helm release | host |
| Name | `service_name = "mcp-shell-<env>"` | release `mcp-shell-<env>` | `service_name=mcp-shell-<env>` |
| Runtime count | `desired_count = 1` | `replicaCount: 1` | one container |
| Rollout | single ECS task replacement; do not run two app tasks concurrently | `strategy.type: Recreate` | restart the one container |
| Hostname | per-env `hostname` and `public_base_url` | per-env `hostname` and `public_base_url` | per-env `hostname` and `public_base_url` |
| Identity | per-env Auth0 app/audience | per-env Auth0 app/audience | per-env Auth0 app/audience |
| Promotion | same `image_ref` digest | same `image_ref` digest | same `image_ref` digest |
| Prod gate | GitHub Environment + prod apply role | operator or cluster release gate | host access gate |
