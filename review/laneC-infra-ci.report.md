# mcp-shell Lane C Infra + CI Review

## Verdict

Status: RISK.

The claim "deploy mcp-shell-dev by reusing all 9 finance-mcp-v2-infra modules with only a new environment root and zero module edits" is false as stated.

Confirmed reusable as-is for a second service: `network` if used in no-create mode, `ecr`, `cloudfront_alb` for a new distribution, `waf` with its current limited count override contract, and `github_oidc` for an app deploy role.

Reusable with naming debt or explicit overrides: `alb` only for a new ALB, `observability` only if `audit_log_group_name` is explicitly set, and `exports_bucket` only if exports are actually part of the shell.

Not deployable as-is for the TypeScript/distroless shell: `ecs_app`. It creates its own ECS cluster, injects `FINANCE_*` environment variables, and hardcodes a Python `CMD-SHELL` container health check. That health check is incompatible with the Node distroless runtime described in the review context.

## Module Contract Review

| Module | Supports parallel `mcp-shell-dev` without module edits? | Evidence | Verdict |
| --- | --- | --- | --- |
| `network` | Yes for existing VPC/subnet reuse. It accepts `create_vpc=false` plus `vpc_id`, `public_subnet_ids`, and `private_subnet_ids`. | Contract: `modules/network/variables.tf:6`, `modules/network/variables.tf:18`, `modules/network/variables.tf:24`, `modules/network/variables.tf:30`. Existing IDs pass through outputs at `modules/network/outputs.tf:1`, `modules/network/outputs.tf:6`, `modules/network/outputs.tf:11`. | CONFIRMED |
| `alb` | Yes only as a separate ALB/target group/listener stack. No shared listener or host-header routing contract exists. | Contract takes VPC/subnets, origin mode, cert, port, and health path at `modules/alb/variables.tf:6`, `modules/alb/variables.tf:11`, `modules/alb/variables.tf:17`, `modules/alb/variables.tf:23`, `modules/alb/variables.tf:51`, `modules/alb/variables.tf:57`, `modules/alb/variables.tf:63`. Implementation creates its own ALB and listeners at `modules/alb/main.tf:81`, `modules/alb/main.tf:140`, `modules/alb/main.tf:152`, `modules/alb/main.tf:214`, `modules/alb/main.tf:228`. | CONFIRMED, but shared-ALB reuse is FALSE |
| `cloudfront_alb` | Yes for a new CloudFront distribution in front of one ALB origin. It does not create Route53 records. | Contract takes ALB DNS, origin id, cert ARN, aliases, WAF ARN, and VPC origin id at `modules/cloudfront_alb/variables.tf:6`, `modules/cloudfront_alb/variables.tf:11`, `modules/cloudfront_alb/variables.tf:34`, `modules/cloudfront_alb/variables.tf:39`, `modules/cloudfront_alb/variables.tf:56`, `modules/cloudfront_alb/variables.tf:80`. Distribution is created at `modules/cloudfront_alb/main.tf:16`. Repo search found no Route53 resources in this Terraform path. | CONFIRMED |
| `ecr` | Yes. Repository name is driven by `name_prefix`; no finance-specific inputs. | Contract at `modules/ecr/variables.tf:1`, `modules/ecr/variables.tf:6`, `modules/ecr/variables.tf:12`. Repository name is `${var.name_prefix}-app` at `modules/ecr/main.tf:1`. URL/ARN outputs at `modules/ecr/outputs.tf:1`, `modules/ecr/outputs.tf:6`. | CONFIRMED |
| `ecs_app` | No for mcp-shell as currently scoped. It can create a second finance-shaped ECS app, but not a clean generic Node/distroless shell. | Generic-ish inputs exist for image, command, container name, env, secrets, CPU/memory, and desired count at `modules/ecs_app/variables.tf:31`, `modules/ecs_app/variables.tf:36`, `modules/ecs_app/variables.tf:48`, `modules/ecs_app/variables.tf:174`, `modules/ecs_app/variables.tf:180`, `modules/ecs_app/variables.tf:228`, `modules/ecs_app/variables.tf:234`, `modules/ecs_app/variables.tf:240`. Finance-specific variables start at `modules/ecs_app/variables.tf:74`, `modules/ecs_app/variables.tf:80`, `modules/ecs_app/variables.tf:86`, `modules/ecs_app/variables.tf:104`, `modules/ecs_app/variables.tf:128`, `modules/ecs_app/variables.tf:134`, `modules/ecs_app/variables.tf:145`, `modules/ecs_app/variables.tf:151`, `modules/ecs_app/variables.tf:157`. Implementation injects `FINANCE_*` env at `modules/ecs_app/main.tf:4`. It creates an ECS cluster unconditionally at `modules/ecs_app/main.tf:52`. It hardcodes Python in the health check at `modules/ecs_app/main.tf:308`. | RISK, module edit needed |
| `waf` | Yes for a separate dev WebACL, but only with limited count-mode controls. | Contract has `name_prefix`, `scope`, `rate_limit`, and `common_rule_count_overrides` at `modules/waf/variables.tf:1`, `modules/waf/variables.tf:6`, `modules/waf/variables.tf:16`, `modules/waf/variables.tf:22`. CommonRuleSet per-rule count overrides are applied at `modules/waf/main.tf:31`. KnownBadInputs and IP reputation are hardcoded to `override_action none` at `modules/waf/main.tf:51` and `modules/waf/main.tf:73`; rate limit is hardcoded `block` at `modules/waf/main.tf:95`. | CONFIRMED with limitation |
| `observability` | Yes only with explicit shell audit log group. Default remains finance-named. | Contract lets caller override `audit_log_group_name` at `modules/observability/variables.tf:11`; otherwise default is finance-specific per `modules/observability/main.tf:1`. Purpose tag is finance-specific at `modules/observability/main.tf:10`. | CONFIRMED with naming debt |
| `exports_bucket` | Yes for a second exports bucket, if shell needs exports. Not required for Phase 1 unless the app contract needs artifact output. | Contract takes `name_prefix`, optional `bucket_name`, expiry, and tags at `modules/exports_bucket/variables.tf:1`, `modules/exports_bucket/variables.tf:6`, `modules/exports_bucket/variables.tf:12`, `modules/exports_bucket/variables.tf:24`. Implementation has finance-specific descriptions/tags at `modules/exports_bucket/main.tf:7`, `modules/exports_bucket/main.tf:12`, `modules/exports_bucket/main.tf:23`, `modules/exports_bucket/main.tf:26`. | CONFIRMED with naming debt |
| `github_oidc` | Yes for an app deploy role. It is not the Terraform plan/apply role model. | Contract takes `name_prefix`, `stack_name`, GitHub org/repo, allowed subjects, ECR repo ARNs, and ECS pass role ARNs at `modules/github_oidc/variables.tf:1`, `modules/github_oidc/variables.tf:6`, `modules/github_oidc/variables.tf:11`, `modules/github_oidc/variables.tf:16`, `modules/github_oidc/variables.tf:21`, `modules/github_oidc/variables.tf:27`, `modules/github_oidc/variables.tf:32`. Role name is `${var.name_prefix}-${var.stack_name}-github-actions` at `modules/github_oidc/main.tf:33`. Role ARN output is `modules/github_oidc/outputs.tf:1`. | CONFIRMED |

## Topology Decision From Existing Dev Root

VPC/subnets: reuse the existing dev VPC/subnets. The existing dev root does not use data sources; it uses `module.network` in no-create mode and pins the live VPC/subnet IDs in `ci.tfvars`. Dev root calls `module.network` at `environments/dev/main.tf:33`; `create_vpc=false` and live IDs are set in `environments/dev/ci.tfvars:9`, `environments/dev/ci.tfvars:122`, `environments/dev/ci.tfvars:123`, `environments/dev/ci.tfvars:124`.

Recommendation: `mcp-shell-dev` does not need its own VPC. Either use a `network` module instance with `create_vpc=false`, matching current dev, or use data sources in the new root to resolve the same existing VPC/subnets. If the plan specifically says "no network module", that is valid, but it means the plan is not reusing all 9 modules.

ECS cluster: cannot reuse the existing cluster with current `ecs_app`. The module creates `aws_ecs_cluster.this` unconditionally at `modules/ecs_app/main.tf:52` and has no `cluster_arn` or `cluster_name` input in `modules/ecs_app/variables.tf:1`. It only outputs the cluster at `modules/ecs_app/outputs.tf:6` and `modules/ecs_app/outputs.tf:11`.

ALB: use a new ALB if using current modules. The existing ALB module creates its own ALB, target group, and listeners at `modules/alb/main.tf:81`, `modules/alb/main.tf:110`, `modules/alb/main.tf:140`, `modules/alb/main.tf:152`, `modules/alb/main.tf:214`, and `modules/alb/main.tf:228`. There is no variable for `existing_listener_arn`, `host_header_values`, `listener_rule_priority`, `existing_alb_security_group_id`, or `create_alb=false` in `modules/alb/variables.tf:1`.

CloudFront: use a new distribution for `dev.mcp.sprintray-ai.com`. The module creates one `aws_cloudfront_distribution` at `modules/cloudfront_alb/main.tf:16` and accepts aliases at `modules/cloudfront_alb/variables.tf:39`. It does not manage DNS. The existing prod tfvars comment identifies a wildcard `*.sprintray-ai.com` cert at `environments/prod/ci.tfvars:78`; that wildcard does not cover `dev.mcp.sprintray-ai.com`. Use an ACM cert in us-east-1 for `dev.mcp.sprintray-ai.com` or `*.mcp.sprintray-ai.com`.

## State Backend

No `backend.tf` exists in the current dev root. The backend block is in `environments/dev/versions.tf`.

Existing dev backend:

- bucket: `finance-mcp-v2-tfstate-515157921780-us-west-2` at `environments/dev/versions.tf:16`
- key: `env/dev/core/terraform.tfstate` at `environments/dev/versions.tf:17`
- region: `us-west-2` at `environments/dev/versions.tf:18`
- DynamoDB lock table: `finance-mcp-v2-tflocks` at `environments/dev/versions.tf:19`
- encryption: `true` at `environments/dev/versions.tf:20`

Recommended `mcp-shell-dev` key if reusing the existing backend primitives:

```hcl
key = "env/mcp-shell-dev/core/terraform.tfstate"
```

This keeps the state object name honest. The backend bucket/table names remain finance-specific naming debt; creating a clean `mcp-shell` state bucket/table would require a separate bootstrap step outside the "new env root only" claim.

The existing CI IAM root must also allow the new state prefix. Today `state_key_prefixes` defaults only to `["env/dev/core", "env/prod/core"]` at `environments/ci/variables.tf:43`.

## Required Module Changes Before A Real Deploy

These are the minimum changes needed to make the current module library honestly support `mcp-shell-dev`:

1. `ecs_app`: add optional `cluster_name` or `cluster_arn` plus `create_cluster`, or accept that every shell service gets a new ECS cluster. Current cluster is unconditional at `modules/ecs_app/main.tf:52`.
2. `ecs_app`: replace hardcoded `contract_environment` with a caller-supplied `environment` map, or add a `contract_environment` variable. Current injected env is finance-specific at `modules/ecs_app/main.tf:4`.
3. `ecs_app`: add `health_check_command` or `enable_container_health_check`. Current Python `CMD-SHELL` is at `modules/ecs_app/main.tf:308` and is not compatible with Node distroless.
4. `ecs_app`: if app-repo direct deploy remains required, add `lifecycle { ignore_changes = [task_definition] }` on `aws_ecs_service.app`, or Terraform will continue owning the task definition pointer at `modules/ecs_app/main.tf:326`.
5. `alb`: only if shared ALB is required, add target-group-only/listener-rule mode with host-header inputs. Current module has no shared listener variables in `modules/alb/variables.tf:1`.
6. `waf`: if dev must run full observe-only count mode, add per-managed-group `override_action = count` and rate-limit count controls. Current module only supports CommonRuleSet per-rule count overrides at `modules/waf/variables.tf:22`.

## New `environments/mcp-shell-dev/` Root Spec

This is the buildable file spec, with the caveat above that `ecs_app` must be fixed before the root can successfully run a Node distroless shell.

### `backend.tf` - about 8 LOC - new

Use the existing backend bucket/table with a distinct key:

```hcl
terraform {
  backend "s3" {
    bucket         = "finance-mcp-v2-tfstate-515157921780-us-west-2"
    key            = "env/mcp-shell-dev/core/terraform.tfstate"
    region         = "us-west-2"
    dynamodb_table = "finance-mcp-v2-tflocks"
    encrypt        = true
  }
}
```

### `providers.tf` - about 32 LOC - new

Use required Terraform `>= 1.6.0`, AWS `~> 5.0`, TLS `~> 4.0`, provider `aws` in `var.aws_region`, and provider alias `aws.us_east_1` for CloudFront WAF/ACM, matching `environments/dev/versions.tf:1` and `environments/dev/versions.tf:24`.

### `main.tf` - about 190 LOC - new

Use source paths exactly from the existing root:

- `module "alb"`: `source = "../../modules/alb"` as in `environments/dev/main.tf:46`
- `module "waf"`: `source = "../../modules/waf"` as in `environments/dev/main.tf:67`
- `module "cloudfront_alb"`: `source = "../../modules/cloudfront_alb"` as in `environments/dev/main.tf:84`
- `module "ecr"`: `source = "../../modules/ecr"` as in `environments/dev/main.tf:104`
- `module "ecs_app"`: `source = "../../modules/ecs_app"` as in `environments/dev/main.tf:123`
- `module "observability"`: `source = "../../modules/observability"` as in `environments/dev/main.tf:178`
- `module "github_oidc"`: `source = "../../modules/github_oidc"` as in `environments/dev/main.tf:190`

Recommended locals:

```hcl
locals {
  project      = "mcp-shell"
  environment  = "dev"
  name_prefix  = "mcp-shell-dev"
  public_url   = "https://dev.mcp.sprintray-ai.com"
  common_tags = merge(var.tags, {
    Project     = "mcp-shell"
    Environment = "dev"
    Stack       = "shell-core"
    ManagedBy   = "terraform"
  })
}
```

VPC wiring:

- Either call `module "network"` with `create_vpc=false`, `vpc_id`, `public_subnet_ids`, and `private_subnet_ids`, matching current dev.
- Or use `data "aws_vpc"` and `data "aws_subnet"` to validate the passed IDs, then pass IDs directly to `alb` and `ecs_app`.
- Do not create a new VPC for Phase 1.

Module calls:

- `alb`: `name_prefix`, `vpc_id`, `public_subnet_ids`, `private_subnet_ids`, `origin_mode = "public_header"` for dev, `vpc_cidr`, `ingress_cidr_blocks`, `container_port`, `health_check_path`, `idle_timeout`, `origin_verify_secret`, `tags`.
- `waf`: provider `aws.us_east_1`; `name_prefix`, `scope = "CLOUDFRONT"`, `rate_limit`, `common_rule_count_overrides = ["NoUserAgent_HEADER"]`, logging inputs, tags.
- `cloudfront_alb`: `name_prefix`, `alb_dns_name`, `origin_id = "mcp-shell-dev-alb"`, `origin_mode`, `origin_verify_secret`, `acm_certificate_arn`, `aliases = ["dev.mcp.sprintray-ai.com"]`, `comment = "mcp-shell dev core"`, `price_class`, `waf_web_acl_arn`, log inputs, `origin_protocol_policy`, tags.
- `ecr`: `name_prefix`, `scan_on_push`, optional KMS key, tags.
- `ecs_app`: after module fixes, pass `name_prefix`, region, VPC/subnets, `alb_security_group_id`, `target_group_arn`, `app_image`, `container_name = "mcp-shell"`, `container_port`, command, public URL, auth issuer/audience/JWKS, app env map, secrets map, CPU/memory, desired count, health check, logs, tags. With the current module, the exact available inputs are `modules/ecs_app/variables.tf:1` through `modules/ecs_app/variables.tf:297`, but using them as-is will still inject finance env and fail the health check.
- `observability`: `audit_log_group_name = "/mcp-shell/dev/audit"` to avoid the finance default at `modules/observability/main.tf:1`.
- `github_oidc`: `name_prefix = "mcp-shell-dev"`, `stack_name = "core"`, app repo org/repo, explicit allowed subjects, `ecr_repository_arns = [module.ecr.repository_arn]`, `ecs_pass_role_arns = [module.ecs_app.execution_role_arn, module.ecs_app.task_role_arn]`.

Do not instantiate `exports_bucket` unless Phase 1 shell actually needs artifact storage. If it is omitted, pass exports-disabled values into the fixed `ecs_app`. If the current `ecs_app` remains unchanged, `exports_output_dir` is required by `modules/ecs_app/variables.tf:140`.

### `variables.tf` - about 120 LOC - new

Variables:

- `aws_region`, default `us-west-2`
- `vpc_id`, `vpc_cidr`, `public_subnet_ids`, `private_subnet_ids`
- `container_port`, default `8000`
- `health_check_path`, default `/health`
- `app_image`, with digest validation for Terraform-owned deploys
- `public_base_url`, default `https://dev.mcp.sprintray-ai.com`
- `auth_issuer`, `auth_audience`, `jwks_url`
- `extra_environment`, `secrets`
- `origin_mode`, default `public_header`
- `origin_verify_secret`, sensitive, no default
- `cloudfront_acm_certificate_arn`
- `cloudfront_aliases`, default `["dev.mcp.sprintray-ai.com"]`
- `cloudfront_price_class`, default `PriceClass_100`
- `waf_rate_limit`, default `2000`
- `waf_common_rule_count_overrides`, default `["NoUserAgent_HEADER"]`
- `task_cpu`, `task_memory`, `desired_count`
- `enable_github_oidc`, `github_org`, `github_repo`, `github_allowed_subjects`, `github_oidc_provider_arn`
- `tags`

### `outputs.tf` - about 45 LOC - new

Outputs:

- `alb_dns_name = module.alb.alb_dns_name`
- `cloudfront_domain_name = module.cloudfront_alb.domain_name`
- `cloudfront_distribution_id = module.cloudfront_alb.distribution_id`
- `cloudfront_hosted_zone_id = module.cloudfront_alb.hosted_zone_id`
- `ecr_repository_url = module.ecr.repository_url`
- `ecs_cluster_name = module.ecs_app.cluster_name`
- `ecs_service_name = module.ecs_app.service_name`
- `ecs_task_definition_arn = module.ecs_app.task_definition_arn`
- `task_role_arn = module.ecs_app.task_role_arn`
- `execution_role_arn = module.ecs_app.execution_role_arn`
- `github_actions_role_arn = try(module.github_oidc[0].role_arn, null)`
- `audit_log_group_name = module.observability.audit_log_group_name`

The `ecs_app` output names are confirmed at `modules/ecs_app/outputs.tf:6`, `modules/ecs_app/outputs.tf:16`, `modules/ecs_app/outputs.tf:26`, `modules/ecs_app/outputs.tf:36`, and `modules/ecs_app/outputs.tf:41`. The GitHub Actions role output is confirmed at `modules/github_oidc/outputs.tf:1`.

### `ci.tfvars` - about 70 LOC - new

Tracked, non-secret values only:

- `aws_region = "us-west-2"`
- existing dev VPC/subnet IDs, following `environments/dev/ci.tfvars:122`
- `vpc_cidr = "10.40.0.0/16"` if reusing the current dev VPC CIDR from `environments/dev/ci.tfvars:10`
- digest-pinned `app_image` placeholder before CI enablement
- Auth0 issuer/audience/JWKS values
- `public_base_url = "https://dev.mcp.sprintray-ai.com"`
- `cloudfront_aliases = ["dev.mcp.sprintray-ai.com"]`
- `cloudfront_acm_certificate_arn = "<us-east-1 cert for dev.mcp.sprintray-ai.com>"`
- `waf_common_rule_count_overrides = ["NoUserAgent_HEADER"]`
- `enable_github_oidc = true`
- app repo `github_org`, `github_repo`, and explicit `github_allowed_subjects`

Do not commit `origin_verify_secret`; current dev CI passes it through `TF_VAR_origin_verify_secret` from a GitHub secret at `.github/workflows/terraform.yml:199`.

## CI Spec

### App repo: `.github/workflows/ci.yml` - about 55 LOC - new

Triggers: PRs and pushes to main.

Steps:

1. Checkout.
2. Setup Node 22. The scaffold requires Node `>=22.13` at `finance-mcp-v3/package.json:6`.
3. `npm ci`.
4. `npm run format:check`.
5. `npm run lint`.
6. `npm run typecheck`.
7. `npm test`.
8. `npm run build`.

The available scripts are confirmed at `finance-mcp-v3/package.json:9`.

### App repo: `.github/workflows/deploy-dev.yml` - about 110 LOC - new, but conflicts with zero-diff unless module ownership changes

The requested direct deploy flow is technically supported by the `github_oidc` app deploy role: ECR push actions are granted at `modules/github_oidc/main.tf:68`, ECS deploy actions at `modules/github_oidc/main.tf:88`, and `iam:PassRole` at `modules/github_oidc/main.tf:101`.

However, direct ECS update from the app repo conflicts with Terraform zero-diff ownership. Terraform owns `aws_ecs_service.app.task_definition` at `modules/ecs_app/main.tf:326`, and existing infra CI requires digest-pinned `app_image` in `ci.tfvars` at `.github/workflows/terraform.yml:176` and `.github/workflows/terraform.yml:318`. The CI docs explicitly say image deploys stay in the Terraform pipeline through immutable `app_image` at `docs/ci.md:72`.

Compliant recommendation:

1. App `deploy-dev.yml` builds and pushes `linux/arm64` image to ECR using unique tag `${{ github.sha }}`. ARM64 is required by `modules/ecs_app/main.tf:281`.
2. App workflow captures the image digest.
3. App workflow opens or updates an infra PR changing `infra/terraform/environments/mcp-shell-dev/ci.tfvars` `app_image` to `repository@sha256:<digest>`.
4. Infra PR plan validates zero diff except the intended task definition update.
5. Merge to main applies dev.

If a direct app deploy is still required, then `ecs_app` must be changed to ignore service task-definition drift or Terraform will later revert the service. Direct deploy steps would be:

1. Configure AWS OIDC with role ARN output by `module.github_oidc.role_arn`.
2. Login to ECR.
3. Build/push with `docker buildx build --platform linux/arm64 --push`.
4. Fetch current task definition by service.
5. Render the new image for container `mcp-shell`.
6. Register task definition and update ECS service.
7. Wait for service stability.
8. Probe `GET /health`, `GET /ready`, `GET /.well-known/oauth-protected-resource/mcp`, and unauthenticated `POST /mcp` expecting a bearer challenge.

Required app repo variables:

- `AWS_REGION = us-west-2`
- `AWS_ROLE_ARN_DEV = <github_actions_role_arn output>`
- `ECR_REPOSITORY_URL = <ecr_repository_url output>`
- `ECS_CLUSTER_NAME = <ecs_cluster_name output>`
- `ECS_SERVICE_NAME = <ecs_service_name output>`
- `ECS_CONTAINER_NAME = mcp-shell`
- `PUBLIC_BASE_URL = https://dev.mcp.sprintray-ai.com`

### Infra repo: `.github/workflows/tf-plan.yml` - about 105 LOC - new or split from existing `terraform.yml`

Pattern must match the existing standard:

- PR trigger on `infra/terraform/**` and workflow changes.
- Gate on `TF_PLAN_ENABLED=true`, matching `.github/workflows/terraform.yml:31`.
- `terraform fmt -check -recursive infra/terraform`.
- Assume plan role through GitHub OIDC.
- `terraform init`, `terraform validate`, `terraform plan -var-file=ci.tfvars -out=tfplan`.
- Pass `TF_VAR_origin_verify_secret` from a GitHub secret when `origin_mode=public_header`.
- Comment plan summary on the PR.

Current workflow uses `TF_PLAN_ROLE_DEV` and `TF_PLAN_ROLE_PROD` at `.github/workflows/terraform.yml:120`. For honest multi-service naming, use `TF_PLAN_ROLE_MCP_SHELL_DEV`, or update the existing CI IAM root and workflow matrix to include `mcp-shell-dev`.

### Infra repo: `.github/workflows/tf-apply.yml` - about 85 LOC - new or split from existing `terraform.yml`

Pattern:

- Push to main.
- Gate on `TF_PLAN_ENABLED=true`.
- Concurrency group `terraform-apply-mcp-shell-dev`.
- Assume apply role through GitHub OIDC.
- Check no `VERIFY-LIVE` placeholders.
- Require digest-pinned `app_image`, matching the current apply regex at `.github/workflows/terraform.yml:318`.
- `terraform init`, `terraform validate`, `terraform plan -var-file=ci.tfvars -out=tfplan`, `terraform apply -auto-approve tfplan`.

Required infra repo variables/secrets:

- `TF_PLAN_ENABLED = true`
- `TF_PLAN_ROLE_MCP_SHELL_DEV` or expanded existing `TF_PLAN_ROLE_DEV`
- `TF_APPLY_ROLE_MCP_SHELL_DEV` or expanded existing `TF_APPLY_ROLE_DEV`
- `ORIGIN_VERIFY_SECRET_MCP_SHELL_DEV` as a GitHub Actions secret if dev uses `public_header`
- optional `GITLEAKS_ENABLED = true`

CI IAM caveat: existing CI IAM defaults are finance-specific. `state_key_prefixes` does not include `env/mcp-shell-dev/core` at `environments/ci/variables.tf:43`, and `managed_role_name_prefix` defaults to `finance-mcp-v2-*` at `environments/ci/variables.tf:67`. Those must be updated or replaced with a new CI IAM root before `tf-apply.yml` can manage `mcp-shell-dev` roles.

## WAF Caution

`mcp-shell-dev` does not inherit the prod WebACL instance if it creates its own `module.waf`. It does inherit the same module limitation.

Current prod uses `waf_common_rule_count_overrides = ["NoUserAgent_HEADER"]` at `environments/prod/ci.tfvars:91` and the prod variable default also sets that at `environments/prod/variables.tf:313`. Current dev sets an empty override at `environments/dev/ci.tfvars:89`.

Recommendation for `mcp-shell-dev`: set `waf_common_rule_count_overrides = ["NoUserAgent_HEADER"]` from day one. This keeps the known user-agent false-positive path in count mode for dev clients.

If the intent is broader dev observe-only WAF, the current module cannot do it. It only count-overrides individual CommonRuleSet rules via `modules/waf/variables.tf:22` and `modules/waf/main.tf:31`; it hard-blocks rate limit at `modules/waf/main.tf:95` and leaves KnownBadInputs/IP reputation actions as `none` at `modules/waf/main.tf:51` and `modules/waf/main.tf:73`.

## Naming Recommendation

Use `mcp-shell-dev`, not `finance-mcp-v3-dev`.

Resource naming:

- Terraform environment root: `environments/mcp-shell-dev`
- `project = "mcp-shell"`
- `environment = "dev"`
- `name_prefix = "mcp-shell-dev"`
- ECR: `mcp-shell-dev-app`
- ALB: `mcp-shell-dev-alb`
- ECS cluster/service after current module naming: `mcp-shell-dev-core-cluster`, `mcp-shell-dev-core-svc`
- audit log group: `/mcp-shell/dev/audit`
- app log group after current module naming: `/ecs/mcp-shell-dev-core`
- GitHub Actions role after current module naming: `mcp-shell-dev-core-github-actions`
- CloudFront alias: `dev.mcp.sprintray-ai.com`

Tradeoff: the shell is intended to be multi-tenant. `finance-mcp-v3-dev` would be correct only for a finance-specific adapter deployment that happens to use the shell. Phase 1 is the generic shell with an example adapter, so `mcp-shell-dev` is the truthful name.

## Infra / CI File Table

| File | LOC est | new/reuse | Notes |
| --- | ---: | --- | --- |
| `infra/terraform/modules/network/{variables,main,outputs}.tf` | 181 | reuse | Supports no-create VPC reuse; optional if using root data sources instead. |
| `infra/terraform/modules/alb/{variables,main,outputs}.tf` | 422 | reuse | Reuse only for a new ALB; shared listener claim is false. |
| `infra/terraform/modules/cloudfront_alb/{variables,main,outputs}.tf` | 229 | reuse | Reuse for new distribution; DNS not covered. |
| `infra/terraform/modules/ecr/{variables,main,outputs}.tf` | 51 | reuse | Reuse as-is. |
| `infra/terraform/modules/ecs_app/{variables,main,outputs}.tf` | 715 | reuse-after-edit | Current contract is finance-shaped and health check is not distroless-safe. |
| `infra/terraform/modules/waf/{variables,main,outputs}.tf` | 214 | reuse | Reuse with `NoUserAgent_HEADER` count override; broader count mode needs edit. |
| `infra/terraform/modules/observability/{variables,main,outputs}.tf` | 83 | reuse | Reuse with explicit `/mcp-shell/dev/audit`. |
| `infra/terraform/modules/exports_bucket/{variables,main,outputs}.tf` | 149 | reuse/defer | Defer unless shell needs exports. |
| `infra/terraform/modules/github_oidc/{variables,main,outputs}.tf` | 171 | reuse | Reuse for app deploy role, not Terraform plan/apply. |
| `infra/terraform/environments/mcp-shell-dev/backend.tf` | 8 | new | Existing backend block lives in `versions.tf`; new root can split it out. |
| `infra/terraform/environments/mcp-shell-dev/providers.tf` | 32 | new | Required providers plus `aws.us_east_1`. |
| `infra/terraform/environments/mcp-shell-dev/main.tf` | 190 | new | Composition root; cannot be truly deployable until `ecs_app` is fixed. |
| `infra/terraform/environments/mcp-shell-dev/variables.tf` | 120 | new | Shell-specific names; avoid finance DB variables. |
| `infra/terraform/environments/mcp-shell-dev/outputs.tf` | 45 | new | Publish ECR, ECS, CloudFront, role ARNs. |
| `infra/terraform/environments/mcp-shell-dev/ci.tfvars` | 70 | new | Tracked non-secret values; digest-pinned image; no origin secret literal. |
| `mcp-shell/.github/workflows/ci.yml` | 55 | new | Node 22 install, format, lint, typecheck, test, build. |
| `mcp-shell/.github/workflows/deploy-dev.yml` | 110 | new/risk | Direct ECS deploy conflicts with Terraform zero-diff unless `ecs_app` ownership changes. |
| `finance-mcp-v2-infra/.github/workflows/tf-plan.yml` | 105 | new or split | Plan-on-PR for `mcp-shell-dev`; can be split from existing `terraform.yml`. |
| `finance-mcp-v2-infra/.github/workflows/tf-apply.yml` | 85 | new or split | Apply-on-main for `mcp-shell-dev`; must use OIDC apply role and digest-pinned image. |
| `finance-mcp-v2-infra/infra/terraform/environments/ci/*` | 20-40 | reuse-after-edit | Add state prefix and mcp-shell role-name scope, or create separate CI IAM root. |
