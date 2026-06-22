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
- AWS permissions for Terraform; see [../IAM-POLICIES.md](../IAM-POLICIES.md).
- Either an existing VPC with public and private subnets, or `create_vpc = true`.
- Shared Terraform state bootstrap from `../aws-bootstrap.md`.

### BYO VPC network prerequisites

When `create_vpc = false`, private task subnets need outbound reachability through NAT or VPC
endpoints for ECR API, ECR Docker registry, CloudWatch Logs, S3 for ECR layers, and Secrets Manager
when `runtime_secrets` is non-empty. Tasks also need internet/NAT reachability to the Auth0 issuer
and JWKS URL.

Missing egress usually appears as ECS task-start failures. Missing Auth0/JWKS reachability can also
surface as repeated `401` responses because token verification cannot fetch signing keys.

## 3. Single-node caveat

Read the shared caveat in `../README.md#single-node-caveat`. This profile intentionally runs exactly
one always-on task: no autoscaling, no scale-to-zero, and deploys briefly drop in-memory MCP sessions.

## 4. Native input mapping

The canonical input contract is in `../README.md#uniform-input-contract`.

For this profile, those logical names are the Terraform variable names in `terraform.tfvars`.
`image_ref` becomes the ECS container image, `hostname` is the ALB or CloudFront DNS name, `tls_cert`
is the regional ACM certificate for the ALB HTTPS listener, and `aws_region` drives the provider and
awslogs region.

Profile-only inputs include `create_vpc`, subnet IDs, `task_cpu`, `task_memory`,
`log_retention_days`, `runtime_secrets`, `runtime_secrets_kms_key_arn`,
`enable_cloudfront_waf`, `cloudfront_tls_cert`, `origin_hostname`,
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

### Edge hardening

The ALB bypass controls activate only when `enable_cloudfront_waf = true`. In that mode, CloudFront
sends a generated `X-Origin-Verify` header to the origin, the ALB HTTPS listener returns `403` by
default, and a listener rule forwards traffic only when that header matches. The ALB security group
also restricts `:443` ingress to the AWS-managed CloudFront origin-facing prefix list while keeping
`:80` redirect behavior unchanged.

For CloudFront-to-ALB HTTPS, set `origin_hostname` to a DNS name that points at the ALB and is
covered by `tls_cert`. If `origin_hostname = null`, CloudFront uses the ALB DNS name, which preserves
the default behavior but requires the operator to account for origin certificate name matching before
enabling edge.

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

`scripts/preflight.sh` is a single-env helper for `terraform.tfvars`. The layered
`common.auto.tfvars` plus `environments/<env>.tfvars` model is validated by Terraform and the CD
helper.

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
- CloudFront viewer TLS errors: `cloudfront_tls_cert` must be an ACM ARN from `us-east-1`.
- CloudFront origin TLS errors: set `origin_hostname` to a DNS name that points at the ALB and is
  covered by `tls_cert`.

## 13. Continuous deployment

For downstream plan-on-PR and apply-on-merge templates, see [CD.md](./CD.md).
