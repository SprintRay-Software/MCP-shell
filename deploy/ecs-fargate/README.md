# ECS Fargate profile

## 1. Profile fit

Use this profile when you have an AWS account and want a self-contained Terraform root for one
ALB-fronted Fargate task. The default path is ALB-only. CloudFront and WAF are available through
`enable_cloudfront_waf = true`, but they are not the baseline.

## 2. Prereqs

- Terraform installed locally.
- An AWS account with credentials for the target region.
- A regional ACM certificate ARN in `tls_cert` for `hostname`.
- Auth0 issuer, audience, and JWKS URL for this tenant.
- Auth0 tenant setup: see [../AUTH0.md](../AUTH0.md).
- A digest-pinned container image; see `../IMAGE.md`.
- Either an existing VPC with public and private subnets, or `create_vpc = true`.
- Shared Terraform state bootstrap from `../aws-bootstrap.md`.

## 3. Single-node caveat

Read the shared caveat in `../README.md#single-node-caveat`. This profile intentionally runs exactly
one always-on task: no autoscaling, no scale-to-zero, and deploys briefly drop in-memory MCP sessions.

## 4. Native input mapping

The canonical input contract is in `../README.md#uniform-input-contract`.

| Logical input | Terraform variable | Runtime mapping |
|---|---|---|
| `image_ref` | `image_ref` | ECS container image |
| `service_name` | `service_name` | `MCP_SHELL_SERVICE_NAME` |
| `hostname` | `hostname` | ALB/CloudFront DNS name |
| `tls_cert` | `tls_cert` | ALB HTTPS listener certificate |
| `auth0_issuer` | `auth0_issuer` | `MCP_SHELL_AUTH_ISSUER` |
| `auth0_audience` | `auth0_audience` | `MCP_SHELL_AUTH_AUDIENCE` |
| `auth0_jwks_url` | `auth0_jwks_url` | `MCP_SHELL_JWKS_URL` |
| `public_base_url` | `public_base_url` | `MCP_SHELL_PUBLIC_BASE_URL` |
| `require_auth` | `require_auth` | `MCP_SHELL_REQUIRE_AUTH` |
| `aws_region` | `aws_region` | provider and awslogs region |

Profile-only inputs include `create_vpc`, subnet IDs, `task_cpu`, `task_memory`,
`log_retention_days`, `runtime_secrets`, `runtime_secrets_kms_key_arn`,
`enable_cloudfront_waf`, `cloudfront_tls_cert`,
`waf_rate_limit_per_5m`, `enable_waf_anonymous_ip_list`,
`enable_alb_deletion_protection`, `cloudfront_retain_on_delete`, and `tags`.

## 5. Resources created

Terraform creates security groups, an ALB, an ECS cluster, IAM roles, CloudWatch logs, a Fargate
task definition, and one ECS service. With `create_vpc = true`, it also creates a starter VPC with
public/private subnets and one NAT gateway. With `enable_cloudfront_waf = true`, it adds a
CloudFront distribution and CLOUDFRONT-scope WAF ACL.

### Hardening and edge

When WAF is enabled, the ACL includes AWS managed rule groups and an IP rate limit.
`enable_waf_anonymous_ip_list` opts into the AWS anonymous IP managed rule group.
`enable_alb_deletion_protection` protects the ALB from accidental deletion, and
`cloudfront_retain_on_delete` retains and disables CloudFront instead of deleting it during
destroy. Both deletion-protection toggles default to `false` for starter teardown.

## 6. Runtime secrets

Leave `runtime_secrets = {}` for the example adapter. Real adapters should store API keys, database
credentials, and similar values in AWS Secrets Manager per environment, then inject them into the
container as ECS secrets.

Create the secret outside Terraform and do not commit the value:

```bash
aws secretsmanager create-secret \
  --name mcp-shell/prod/adapter-api-key \
  --secret-string '<real value entered by the operator>'
```

Reference the returned ARN by the environment variable name the adapter expects:

```hcl
runtime_secrets = {
  ADAPTER_API_KEY = "arn:aws:secretsmanager:us-west-2:123456789012:secret:mcp-shell/prod/adapter-api-key-AbCdEf"
}
```

At task launch, ECS fetches the secret with the execution role and exposes it to the adapter as
`process.env.ADAPTER_API_KEY`. If those secrets use a customer-managed KMS key, set
`runtime_secrets_kms_key_arn` to that key ARN so the execution role can decrypt them. SSM Parameter
Store users can extend the same `secrets.valueFrom` pattern with `ssm:GetParameters` on the
execution role.

## 7. Apply

```bash
cd deploy/ecs-fargate
cp backend.hcl.example backend.hcl
cp terraform.tfvars.example terraform.tfvars
```

Fill `backend.hcl` from `../aws-bootstrap.md`, then fill `terraform.tfvars`.
The tfvars examples are laid out as operator control panels; for dev/prod, pass
`environments/common.auto.tfvars` before the selected environment file so the promoted digest
stays shared.

```bash
terraform fmt
terraform init -backend-config=backend.hcl
terraform validate
terraform plan
../../scripts/preflight.sh
terraform apply
```

Point DNS for `hostname` to `dns_target_hostname`: the ALB DNS name by default, or the CloudFront
domain when the optional toggle is enabled.

## 8. Verification

```bash
curl -fsS https://<hostname>/health
curl -fsS https://<hostname>/ready
curl -i https://<hostname>/mcp
```

The unauthenticated MCP request should challenge or reject when `require_auth = true`. Then retry
with a valid scoped bearer token and confirm the intended MCP call succeeds.

For a deterministic re-verify gate, run `scripts/smoke.sh`; the Auth0 token mint and manual curl
shapes remain documented in `deploy/AUTH0.md`.

## 9. Image override

Set `image_ref` to a new digest and apply again. Do not deploy mutable tags; the variable validation
requires `@sha256:`.

## 10. Teardown

Remove the DNS record first, then run:

```bash
terraform destroy
```

Do not destroy the shared bootstrap bucket or lock table until all state using it has been removed
or archived.

## 11. Cost note

Baseline cost is one always-on Fargate task, ALB hours/LCUs, CloudWatch logs, and NAT if
`create_vpc = true`. CloudFront and WAF add their own request, transfer, ACL, and rule charges.

## 12. Troubleshooting

- Target health failing: check `/ready`, task logs, subnet routing, and task SG ingress from ALB.
- Auth failing: confirm `auth0_issuer`, `auth0_audience`, and `auth0_jwks_url`.
- Long MCP streams ending early: confirm ALB `idle_timeout` remains `3600`.
- CloudFront TLS errors: `cloudfront_tls_cert` must be an ACM ARN from `us-east-1`.

## 13. Continuous deployment

For downstream plan-on-PR and apply-on-merge templates, see [CD.md](./CD.md).
