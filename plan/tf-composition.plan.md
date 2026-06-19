# Lane 4 Terraform Composition + Distribution Plan

Scope: Terraform composition and distribution only. No module internals and no app files.

## Folder Tree

```text
mcp-shell/
  .github/
    workflows/
      tf-plan.yml
      tf-apply.yml
  .terraform-docs.yml
  docs/
    consumer-onboarding.md
  infra/
    README.md
    examples/
      full-stack/
        README.md
        versions.tf
        providers.tf
        variables.tf
        main.tf
        edge.tf
        service.tf
        observability.tf
        cicd.tf
        outputs.tf
        terraform.tfvars.example
```

Composition note: `module "edge"` is the published module that owns ALB, target group, listener, CloudFront, and WAF. This follows the locked split between `edge` and `service` in `SYNTHESIS.md:105-110` and the module layout in `SYNTHESIS.md:112-123`. The starter root still composes the full network + ALB/CloudFront/WAF edge + service + ECR + observability + GitHub OIDC stack.

## Status Basis

- CONFIRMED: distribution is Model A: versioned git-ref modules plus a starter env root, not a no-TF platform (`PLAN-BRIEF.md:28-35`, `SYNTHESIS.md:96-132`).
- CONFIRMED: backend must be partial S3 with consumer-provided backend config, not finance's baked bucket/key/table (`PLAN-BRIEF.md:33-35`, `finance-mcp-v2-infra/infra/terraform/environments/dev/versions.tf:15-20`).
- CONFIRMED: finance dev root provides the portable composition order and seams: network, edge pieces, ECR, ECS service consuming `target_group_arn`, observability, GitHub OIDC (`finance-mcp-v2-infra/infra/terraform/environments/dev/main.tf:33-204`).
- CONFIRMED: finance workflow provides the portable CI pattern: `TF_PLAN_ENABLED` gate, fmt, OIDC plan/apply roles, digest-pinned image guard, PR plan comment, and apply on main (`finance-mcp-v2-infra/.github/workflows/terraform.yml:31-49`, `:61-63`, `:120-149`, `:168-202`, `:249-275`, `:294-342`).

## `infra/examples/full-stack/`

Turnkey env root an engineer copies into their own repo or environment folder. Uses git-ref module sources with semver pins. No committed secrets. No baked backend bucket.

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `infra/examples/full-stack/README.md` | Five-step stand-up guide for the example root. | Prereqs; copy root; set tfvars; run bootstrap/backend init; plan/apply; update image by digest. Includes warning that module sources are pinned and should not use `main`. | 95 | net-new, grounded by distribution flow in `SYNTHESIS.md:124-132` |
| `infra/examples/full-stack/versions.tf` | Terraform and provider constraints plus partial backend. | `required_version >= 1.6.0`; `aws ~> 5.0`; `tls ~> 4.0` only if required by composed modules; `backend "s3" {}` with no bucket/key/region/table values. | 24 | adapt-from-ref: provider constraints from `finance-mcp-v2-infra/infra/terraform/environments/dev/versions.tf:1-13`; partial backend replaces baked values at `:15-20` |
| `infra/examples/full-stack/providers.tf` | AWS providers for regional resources and edge resources. | Default `aws` provider uses `var.aws_region`; alias `aws.us_east_1` uses `us-east-1` for CloudFront viewer cert/WAF; default tags from `local.common_tags`. | 32 | adapt-from-ref: provider and `us_east_1` alias pattern from `finance-mcp-v2-infra/infra/terraform/environments/dev/versions.tf:24-39` |
| `infra/examples/full-stack/variables.tf` | Portable inputs for the full-stack root. | Required or common vars: `project`, `environment`, `aws_region`, `vpc_id`, `vpc_cidr`, `public_subnet_ids`, `private_subnet_ids`, `hostname`, `cloudfront_acm_certificate_arn`, `auth_issuer`, `auth_audience`, `jwks_url`, `app_image` with digest validation, `github_org`, `github_repo`, plus defaults for port, health path, CPU/memory, WAF, tags, and origin mode. | 145 | adapt-from-ref: portable variable groups from `finance-mcp-v2-infra/infra/terraform/environments/dev/variables.tf:1-53`, `:72-90`, `:110-132`, `:230-329`, `:415-479`; strip finance-specific vars at `:55-70`, `:134-210`, `:355-377` |
| `infra/examples/full-stack/main.tf` | Root locals plus network and ECR composition. | `locals` for `name_prefix`, `public_base_url`, `common_tags`; `module "network"` and `module "ecr"` using git-ref sources; no finance env/secrets construction. | 75 | adapt-from-ref: locals/network/ECR shape from `finance-mcp-v2-infra/infra/terraform/environments/dev/main.tf:1-44`, `:104-111`; strip finance secret locals at `:10-23` |
| `infra/examples/full-stack/edge.tf` | Edge composition through the published edge module. | `module "edge"` with `providers = { aws.us_east_1 = aws.us_east_1 }`, VPC/subnet IDs, `hostname`, us-east-1 ACM ARN, origin verification, ALB health path, WAF settings, CloudFront price/log settings. Exposes `module.edge.default_target_group_arn` to service. | 85 | adapt-from-ref: finance ALB/WAF/CloudFront wiring from `finance-mcp-v2-infra/infra/terraform/environments/dev/main.tf:46-102`; synthesized into `edge` per `SYNTHESIS.md:105-110`, `:118` |
| `infra/examples/full-stack/service.tf` | ECS service composition against the edge target group. | `module "service"` with `target_group_arn = module.edge.default_target_group_arn`, `alb_security_group_id`, digest-pinned image, `container_name = "mcp-shell"`, generic `environment` map for `MCP_SHELL_*`, auth issuer/audience/JWKS, health check command, desired count, CPU/memory. | 95 | adapt-from-ref: finance service seam and ECS call from `finance-mcp-v2-infra/infra/terraform/environments/dev/main.tf:123-176`; keep `target_group_arn` seam at `:130-131`, strip finance env at `:140-154` |
| `infra/examples/full-stack/observability.tf` | Alarm composition. | `module "observability"` wired with edge/service metric identifiers and alarm thresholds. No audit log group or task-role grant — audit is stdout → app log group (G1 option a). | 30 | adapt-from-ref: finance observability call from `finance-mcp-v2-infra/infra/terraform/environments/dev/main.tf:178-188`, audit-group/grant args dropped |
| `infra/examples/full-stack/cicd.tf` | Consumer app repo GitHub OIDC role. | `module "cicd_oidc"` with GitHub org/repo, allowed branch subjects, ECR repo ARN, ECS service/task/pass-role ARNs, and optional existing OIDC provider ARN. | 55 | adapt-from-ref: finance GitHub OIDC call from `finance-mcp-v2-infra/infra/terraform/environments/dev/main.tf:190-204`; module name changed from `github_oidc` to `cicd_oidc` per `SYNTHESIS.md:122` |
| `infra/examples/full-stack/outputs.tf` | Values the consumer needs after apply. | CloudFront domain/distribution ID, ALB DNS, ECR repo URL, ECS cluster/service/task definition, app log group, GitHub role ARN, and a DNS hint for the requested hostname. | 63 | adapt-from-ref: output set grounded by `review/laneC-infra-ci.report.md:168-185` and finance module output usage in `finance-mcp-v2-infra/infra/terraform/environments/dev/main.tf:178-204` |
| `infra/examples/full-stack/terraform.tfvars.example` | Copyable non-secret values. | About 10 value groups: project/environment/region; VPC IDs; hostname; us-east-1 ACM ARN; Auth0 issuer/audience/JWKS; digest-pinned image; GitHub org/repo; optional tags. Comments tell users to pass `origin_verify_secret` via `TF_VAR_origin_verify_secret`. | 55 | adapt-from-ref: finance CI-safe tfvars pattern from `finance-mcp-v2-infra/infra/terraform/environments/dev/ci.tfvars:1-7`, `:33-38`, `:74-89`, `:111-124`; secret omission pattern from `:74-76` |

### Example Module Sources

Use literal source pins in the starter root. Terraform module `source` cannot be variable-interpolated.

```hcl
module "network" {
  source = "git::https://github.com/<org>/mcp-shell.git//infra/modules/network?ref=v1.0.0"
}

module "edge" {
  source = "git::https://github.com/<org>/mcp-shell.git//infra/modules/edge?ref=v1.0.0"
}

module "service" {
  source = "git::https://github.com/<org>/mcp-shell.git//infra/modules/service?ref=v1.0.0"
}
```

Same form for `ecr`, `observability`, and `cicd_oidc`:

```hcl
source = "git::https://github.com/<org>/mcp-shell.git//infra/modules/<module>?ref=v1.0.0"
```

Versioning rule: the `mcp-shell` repo owns module tags. A consumer pins a semver tag in every `source` line. Updating modules is a PR that changes `?ref=v1.0.0` to a newer tag and runs Terraform plan before apply. Do not use branch refs. This adapts the synthesis requirement for git-ref semver module sources (`SYNTHESIS.md:124-130`) and intentionally replaces finance's relative module sources (`finance-mcp-v2-infra/infra/terraform/environments/dev/main.tf:33-204`).

## `.github/workflows/`

These workflows belong to the shell repo and are usable by consumers after copying the starter root. They are inert until `TF_PLAN_ENABLED=true`.

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `.github/workflows/tf-plan.yml` | Plan-on-PR workflow for Terraform distribution roots. | PR trigger on `infra/**`, `.terraform-docs.yml`, and workflow changes; `TF_PLAN_ENABLED` gate; checkout; setup Terraform; terraform-docs drift check; `terraform fmt -check -recursive infra`; OIDC assume plan role; `terraform init` with backend config vars; `validate`; digest-pin guard; `terraform plan -var-file=terraform.tfvars`; PR comment and artifact upload. | 140 | adapt-from-ref: gate/fmt/plan/comment/artifact pattern from `finance-mcp-v2-infra/.github/workflows/terraform.yml:31-63`, `:89-119`, `:120-202`, `:203-275` |
| `.github/workflows/tf-apply.yml` | Apply-on-merge workflow for the shell repo's active Terraform root. | Push to `main`; `TF_PLAN_ENABLED` gate; concurrency keyed by `TF_ENV_NAME` with `full-stack` as the default; OIDC assume apply role; reject `VERIFY-LIVE`; enforce digest-pinned `app_image`; `terraform init` with backend config vars; `validate`; `plan`; `apply -auto-approve tfplan`. | 105 | adapt-from-ref: apply-on-main, digest guard, OIDC, init/validate/plan/apply from `finance-mcp-v2-infra/.github/workflows/terraform.yml:277-342`; strip finance role variable names |

Required repository variables for both workflows:

- `TF_PLAN_ENABLED`: must be `true` to activate the workflows. Finance uses this as the inert-by-default gate (`finance-mcp-v2-infra/.github/workflows/terraform.yml:31-49`).
- `TF_WORKING_DIR`: default `infra/examples/full-stack`; consumers may set a copied env root path.
- `AWS_REGION`: default `us-west-2`.
- `TF_BACKEND_BUCKET`, `TF_BACKEND_KEY`, `TF_BACKEND_REGION`, `TF_BACKEND_DYNAMODB_TABLE`: passed through `terraform init -backend-config`.
- `TF_PLAN_ROLE_ARN`: OIDC role used by `tf-plan.yml`.
- `TF_APPLY_ROLE_ARN`: OIDC role used by `tf-apply.yml`.

Required repository secrets:

- `ORIGIN_VERIFY_SECRET`: exported as `TF_VAR_origin_verify_secret` when `origin_mode = "public_header"`, matching the finance workflow secret injection pattern (`finance-mcp-v2-infra/.github/workflows/terraform.yml:198-202`, `:335-342`).

Optional repository variables:

- `TF_VERSION`: default `1.9.8`, matching the finance workflow pin (`finance-mcp-v2-infra/.github/workflows/terraform.yml:20-23`).
- `TF_VAR_FILE`: default `terraform.tfvars`; consumer repos can use `ci.tfvars` if they choose to track non-secret live values.

## Docs Surface

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `.terraform-docs.yml` | Shared terraform-docs config for modules and env roots. | Markdown table output; inject mode; sorted inputs/outputs; show requirements/providers/modules/resources/inputs/outputs; hide empty sections. | 35 | net-new |
| `infra/README.md` | Distribution catalog for the Terraform package. | Module list, source pin examples, release/tag policy, backend policy, docs generation command, and "do not source finance refs" guardrail. | 85 | net-new, grounded by `SYNTHESIS.md:124-132`, `:134-145` |
| `docs/consumer-onboarding.md` | Exact engineer-facing onboarding runbook. | Prereqs, bootstrap, copy full-stack example, edit module source org/ref and tfvars, init with backend config, plan/apply, DNS, image digest rollout, CI variable setup, rollback by reverting image digest/ref. | 140 | net-new, grounded by consumer flow in `SYNTHESIS.md:124-132` |

Terraform-docs generation:

```bash
terraform-docs markdown table --output-file README.md --output-mode inject infra/modules/network
terraform-docs markdown table --output-file README.md --output-mode inject infra/modules/edge
terraform-docs markdown table --output-file README.md --output-mode inject infra/modules/service
terraform-docs markdown table --output-file README.md --output-mode inject infra/modules/ecr
terraform-docs markdown table --output-file README.md --output-mode inject infra/modules/observability
terraform-docs markdown table --output-file README.md --output-mode inject infra/modules/cicd_oidc
terraform-docs markdown table --output-file README.md --output-mode inject infra/examples/full-stack
```

`tf-plan.yml` should run the same commands and fail if README injection changes are not committed.

## Partial Backend Mechanics

`infra/examples/full-stack/versions.tf` contains only:

```hcl
terraform {
  backend "s3" {}
}
```

The consumer supplies backend config at init time:

```bash
terraform init \
  -backend-config="bucket=<state-bucket>" \
  -backend-config="key=env/<project>/<environment>/terraform.tfstate" \
  -backend-config="region=<aws-region>" \
  -backend-config="dynamodb_table=<lock-table>" \
  -backend-config="encrypt=true"
```

Bootstrap to migrate flow:

1. Run a temporary local-state bootstrap root that calls:

   ```hcl
   module "bootstrap" {
     source = "git::https://github.com/<org>/mcp-shell.git//infra/modules/bootstrap?ref=v1.0.0"
   }
   ```

2. Capture bootstrap outputs: state bucket, lock table, and GitHub OIDC provider ARN.
3. Copy `infra/examples/full-stack/` into the consumer repo or env path.
4. Set backend config from bootstrap outputs and run `terraform init` for a new root.
5. If the full-stack root was already initialized locally, rerun with `terraform init -migrate-state` and the same backend config.

This deliberately avoids finance's baked backend values in `finance-mcp-v2-infra/infra/terraform/environments/dev/versions.tf:15-20` and implements the locked partial-backend requirement in `SYNTHESIS.md:124-132`.

## Consumer Onboarding Doc Contents

`docs/consumer-onboarding.md` should contain these exact sections:

1. "Choose names and DNS": project slug, environment, hostname, AWS region, GitHub org/repo.
2. "Bootstrap account state": run bootstrap with local state; record bucket/table/OIDC provider.
3. "Copy the starter": copy `infra/examples/full-stack`; replace `<org>` and `?ref=v1.0.0` only when intentionally changing module release.
4. "Fill non-secret tfvars": project, region, VPC ID/subnets, hostname, us-east-1 ACM ARN, Auth0 issuer/audience/JWKS, digest-pinned image, GitHub org/repo.
5. "Pass secrets out of band": `TF_VAR_origin_verify_secret`; never commit it.
6. "Initialize remote state": use `terraform init -backend-config=...`.
7. "Plan and apply": `terraform fmt`, `terraform validate`, `terraform plan -var-file=terraform.tfvars`, `terraform apply`.
8. "Wire DNS": create DNS alias/CNAME to CloudFront output; no Route53 assumption.
9. "Enable CI": set repo variables/secrets, then `TF_PLAN_ENABLED=true`.
10. "Deploy image updates": build/push image, update `app_image` to `repository@sha256:<digest>`, open infra PR, merge to apply.
11. "Upgrade modules": bump `?ref=vN` in a PR and inspect plan.
12. "Rollback": revert `app_image` or module ref and re-apply.

## Split Decisions

- `infra/examples/full-stack/main.tf` is intentionally split. An unsplit env root with locals plus network, edge, service, ECR, observability, and CI OIDC would exceed the Terraform split signal from `PLAN-BRIEF.md:43-47`. The split is cohesive: `main.tf` for shared locals/basic modules, `edge.tf`, `service.tf`, `observability.tf`, and `cicd.tf`.
- No planned file exceeds 150 LOC. `variables.tf` is held near 145 LOC by keeping optional tuning values compact and by not documenting every module input inline.
- `tf-plan.yml` is held near 140 LOC by targeting one configurable working directory instead of a finance-style dev/prod matrix. Finance's workflow matrix and environment discovery are useful but too much ceremony for the shell starter (`finance-mcp-v2-infra/.github/workflows/terraform.yml:64-99`).

## Imports And Dependency Notes

Terraform root dependency graph:

- `providers.tf` depends on `locals.common_tags` from `main.tf` for default tags, matching finance's provider default-tags pattern (`finance-mcp-v2-infra/infra/terraform/environments/dev/versions.tf:24-39`).
- `main.tf` creates `module.network` before all modules that need VPC/subnet IDs and creates `module.ecr` before `module.service` uses the fallback bootstrap image.
- `edge.tf` consumes `module.network.vpc_id`, public/private subnet IDs, and emits `default_target_group_arn`, `alb_security_group_id`, CloudFront outputs, and WAF outputs.
- `service.tf` consumes `module.edge.default_target_group_arn` and `module.edge.alb_security_group_id`; this preserves the finance-proven target group seam (`finance-mcp-v2-infra/infra/terraform/environments/dev/main.tf:123-131`).
- `observability.tf` consumes service name outputs plus edge metric identifiers (no task-role grant — audit is stdout → app log group).
- `cicd.tf` consumes ECR repository ARN plus service execution/task role ARNs for scoped deploy permissions.
- `outputs.tf` re-exports only consumer-useful values; no secrets.

Workflow dependency graph:

- `tf-plan.yml` runs static checks before OIDC and plan. The digest guard runs before `terraform plan`, matching the finance guard (`finance-mcp-v2-infra/.github/workflows/terraform.yml:168-179`).
- `tf-apply.yml` repeats the digest guard and creates a fresh plan before apply, matching finance's apply flow (`finance-mcp-v2-infra/.github/workflows/terraform.yml:308-342`).
- Both workflows use backend config repo variables rather than committed backend values.

## Totals

| Scope | File count | LOC est |
|---|---:|---:|
| `infra/examples/full-stack/` | 11 | 754 |
| `.github/workflows/` | 2 | 245 |
| Docs/config surface | 3 | 260 |
| **Total** | **16** | **1259** |

## Confirmed Vs Assumption

- CONFIRMED: module distribution must use git-ref semver sources and a starter root (`SYNTHESIS.md:124-132`).
- CONFIRMED: service must not own the ALB and must attach to a passed target group (`SYNTHESIS.md:105-110`; `finance-mcp-v2-infra/infra/terraform/environments/dev/main.tf:123-131`).
- CONFIRMED: finance backend values are an anti-pattern for the shell distribution and must become runtime backend config (`finance-mcp-v2-infra/infra/terraform/environments/dev/versions.tf:15-20`; `SYNTHESIS.md:126-132`).
- CONFIRMED: digest-pinned `app_image` is the deploy gate for Terraform-owned task definitions (`SYNTHESIS.md:85-90`; `finance-mcp-v2-infra/.github/workflows/terraform.yml:168-179`, `:308-321`).
- ASSUMPTION: the repository owner in module sources is published as `<org>/mcp-shell`; consumers replace `<org>` with the actual GitHub organization when the repo is created.
- ASSUMPTION: CI targets one active working directory by default, not a dev/prod matrix. Consumers can duplicate workflows or add a matrix after they have multiple real environment roots.
