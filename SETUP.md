# Setup

Operator sequence for adopting `mcp-shell`. The deploy docs own the details; this file is the ordered path and the cross-cutting gotchas.

## How this fits together

The diagrams are runtime views; this file is the do-this-in-order view.

- Architecture diagram: [docs/architecture.drawio](docs/architecture.drawio) shows the ECS deployment topology and the starred hardening deltas that are not fully wired in IaC yet.
- Auth sequence diagram: [docs/auth.html](docs/auth.html) shows browser login, Auth0 token issuance, and per-request JWT validation for `/mcp`.

## Setup path

1. Local dev: use Node `>=22`; run `npm ci && npm run build && npm test`, then `npm run dev` on port `8000`; verify `/health` and `/ready`; set `MCP_SHELL_REQUIRE_AUTH=false` for auth-off development; the example adapter runs by default. See [README.md](README.md).
2. Adapter, only if customizing: implement a `GovernedAdapter` in [src/core/types.ts](src/core/types.ts) with `declaredScopes` using namespace-prefixed scope names, model it on [src/adapters/example](src/adapters/example/index.ts), export it from [src/adapter.ts](src/adapter.ts), and rebuild because adapter wiring is a code change, not an env switch.
3. Auth0: follow [deploy/AUTH0.md](deploy/AUTH0.md); its M2M application is for token smoke-testing and is distinct from the interactive browser auth-code + PKCE flow a real MCP client uses in [docs/auth.html](docs/auth.html); adapter scopes must exactly equal Auth0 permission names.
4. Image: follow [deploy/IMAGE.md](deploy/IMAGE.md); `image_ref` is mandatory with no default, so build the image, push it to your registry, and capture the digest.
5. AWS prerequisites: follow [deploy/aws-bootstrap.md](deploy/aws-bootstrap.md) and [deploy/ecs-fargate/README.md](deploy/ecs-fargate/README.md); you need S3 backend and DynamoDB lock resources, a regional ACM cert for the ALB, a us-east-1 cert only for optional CloudFront, a controlled hostname, BYO VPC/subnets or `create_vpc=true`, Terraform, and AWS credentials; OIDC is optional for GitHub Actions CD only; bootstrap creates none of app secrets, DNS, ACM, Auth0, or registries.
6. Pick a profile: use [deploy/README.md](deploy/README.md); ECS Fargate, Kubernetes, and Compose are deployable, while Lambda is roadmap-only; every profile runs one always-on instance because the transport is in-memory, so there is no scale-out or scale-to-zero path.
7. Config and apply: for ECS, [deploy/ecs-fargate/README.md](deploy/ecs-fargate/README.md) owns the flow; no-default tfvars are `image_ref`, `hostname`, `tls_cert`, `auth0_issuer`, `auth0_audience`, `auth0_jwks_url`, and `public_base_url`; copy `backend.hcl` and `terraform.tfvars`, then run `terraform fmt`, `terraform init`, `terraform validate`, `terraform plan`, and `terraform apply`; use no Terraform workspaces per [deploy/ENVIRONMENTS.md](deploy/ENVIRONMENTS.md); use `aws_region`, not `region`; `service_name`, `require_auth`, and `create_vpc` have defaults.
8. DNS, post-apply: after Terraform apply, point `<hostname>` at the `dns_target_hostname` output from [deploy/ecs-fargate/README.md](deploy/ecs-fargate/README.md); this target is not known before apply.
9. Verify: use [deploy/AUTH0.md](deploy/AUTH0.md) and [deploy/ecs-fargate/README.md](deploy/ecs-fargate/README.md); `/health` and `/ready` return 200 behind the ALB, `.well-known` discovery resolves and points at your Auth0 tenant, a token carrying the tested capability's required scopes succeeds at `/mcp`, and a no-token `/mcp` call returns `401` with a bearer challenge.
