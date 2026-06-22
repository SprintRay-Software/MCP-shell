# mcp-shell deployment profiles

Phase B ships multiple deployment profiles over one portable container image. Pick the profile that
matches the infrastructure you already have, supply the same logical inputs, and run your own
per-account instance with no shared secrets.

## Profile selector

- Already have a Kubernetes cluster? Use `deploy/k8s/`.
- Have an AWS account but no cluster? Use `deploy/ecs-fargate/`.
- Want a VPS, local host, or smallest footprint? Use `deploy/compose/`.
- Need scale-to-zero or serverless? Track `deploy/lambda/`; it is a roadmap stub until the app
  transport becomes stateless or gains external session storage.

AWS App Runner and EKS-from-scratch are intentionally out of Phase B.

## Uniform input contract

Use these logical names in every profile. Profiles map them to Terraform variables, Helm values, or
compose `.env` entries; the app receives only the runtime env vars shown here.

| Logical input | Meaning | Runtime/profile mapping |
|---|---|---|
| `image_ref` | Full image ref including digest, such as `<your-registry>/mcp-shell@sha256:<digest>` | Container image reference |
| `service_name` | Logical service name | `MCP_SHELL_SERVICE_NAME` |
| `hostname` | Public custom domain, such as `mcp.example.com` | Ingress, DNS, TLS, and `public_base_url` source |
| `tls_cert` | ACM ARN for AWS profiles, cert secret/path for k8s or compose | Profile-specific TLS input |
| `auth0_issuer` | Auth0 issuer URL for this account or tenant | `MCP_SHELL_AUTH_ISSUER` |
| `auth0_audience` | Auth0 API audience | `MCP_SHELL_AUTH_AUDIENCE` |
| `auth0_jwks_url` | Auth0 JWKS endpoint | `MCP_SHELL_JWKS_URL` |
| `public_base_url` | External base URL, normally `https://<hostname>` | `MCP_SHELL_PUBLIC_BASE_URL` |
| `require_auth` | Whether JWT auth is required; default `true` | `MCP_SHELL_REQUIRE_AUTH` |
| `aws_region` | AWS region for AWS-backed profiles | Terraform backend/provider/profile input |

Do not rename these inputs in user-facing docs. Do not duplicate this full table in profile READMEs;
link here and show only the profile-native mapping.

## Single-node caveat

All Tier-1 profiles must run exactly one always-on app instance. The current app owns one
process-wide in-memory `StreamableHTTPTransport` with SSE stream, session, and event state, so
horizontal scale-out and scale-to-zero are out of scope without an app change. Deploys, rollbacks,
and platform recycles briefly drop in-memory MCP sessions; clients reconnect. Rollout strategies
must avoid two live instances at once or explicitly accept short single-instance downtime.

## Shared docs

- Auth0 tenant setup: [deploy/AUTH0.md](./AUTH0.md).
- Image distribution and BYO image path: `deploy/IMAGE.md`.
- Environment model: dev/prod is optional, profile-native, and documented in `deploy/ENVIRONMENTS.md`.
- AWS account bootstrap for state, locking, and optional OIDC: `deploy/aws-bootstrap.md`.
- IAM permission examples for AWS deploy roles: `deploy/IAM-POLICIES.md`.
- Lambda roadmap stub: `deploy/lambda/README.md`.

## Required profile README shape

Each `deploy/<profile>/README.md` must use this order:

1. Profile fit
2. Prereqs
3. Link to shared single-node caveat
4. Native input mapping table using only the logical names above
5. Resources or artifacts created
6. Copy/fill/apply or install steps
7. Verification: `/health`, `/ready`, MCP auth challenge, scoped call
8. Image override using `image_ref`
9. Teardown
10. Cost note
11. Troubleshooting

App CI is separate from Phase B deployment profiles. This layer owns deployment docs, image
publication, and profile validation only.
