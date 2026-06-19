# Lane 3 Terraform Modules Plan

## Module Decomposition Decision

Decision: use one reusable `infra/modules/edge/` module, internally split into `alb.tf`, `waf.tf`, and `cloudfront.tf`, instead of publishing three separate consumer-facing modules.

Rationale:

- CONFIRMED: finance split edge into `modules/alb`, `modules/cloudfront_alb`, and `modules/waf`, but the root has to manually thread `module.alb.alb_dns_name` into CloudFront and `module.waf.web_acl_arn` into CloudFront (`finance-mcp-v2-infra/infra/terraform/environments/dev/main.tf:84-101`). That is boilerplate every consumer would repeat.
- CONFIRMED: the finance ALB module creates its own ALB, target group, and listeners (`finance-mcp-v2-infra/infra/terraform/modules/alb/main.tf:81`, `:110`, `:140`, `:152`, `:214`, `:228`) and has no existing-listener/shared-ALB contract. For mcp-shell Phase 1, one edge module matches the locked "full stack per MCP" decision.
- CONFIRMED: the service/edge seam already exists in the finance root: ECS consumes only `target_group_arn = module.alb.target_group_arn` (`finance-mcp-v2-infra/infra/terraform/environments/dev/main.tf:123-131`). Keep that seam, but expose it from `edge`.
- The future shared-edge path stays open by making `edge` listener-rule-extensible and by keeping `service` ignorant of ALB, CloudFront, and WAF. A later root can instantiate `edge` once with multiple target groups/rules and call `service` N times with the selected `target_group_arn`.
- Split discipline: publish fewer modules, but keep resource-family files small and cohesive. The consumer imports `edge`; maintainers edit `alb.tf`, `waf.tf`, or `cloudfront.tf`.

Rejected decomposition: separate published `alb/`, `cloudfront/`, and `waf/` modules. It gives maximum primitive reuse, but it exports the origin-mode coupling and WAF/CloudFront wiring to every consumer. That is too much ceremony for Model A starter users and does not improve the service-to-edge seam.

## Folder Tree

```text
infra/modules/
  bootstrap/
    versions.tf
    variables.tf
    main.tf
    state.tf
    locks.tf
    oidc.tf
    outputs.tf
  network/
    versions.tf
    variables.tf
    main.tf
    vpc.tf
    outputs.tf
  edge/
    versions.tf
    variables.tf
    waf_variables.tf
    cloudfront_variables.tf
    main.tf
    alb.tf
    waf.tf
    cloudfront.tf
    outputs.tf
  service/
    versions.tf
    variables.tf
    main.tf
    cluster.tf
    logs.tf
    iam.tf
    sg.tf
    task.tf
    service.tf
    autoscaling.tf
    outputs.tf
  ecr/
    versions.tf
    variables.tf
    main.tf
    outputs.tf
  observability/
    versions.tf
    variables.tf
    logs.tf
    iam.tf
    alarms.tf
    outputs.tf
  cicd_oidc/
    versions.tf
    variables.tf
    main.tf
    policies.tf
    outputs.tf
```

## `bootstrap/`

One-time per account/region. Run with local state, then consumers migrate environment state to the created bucket/table. No env root, backend file, or CI workflow belongs here.

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `infra/modules/bootstrap/versions.tf` | Provider and Terraform constraints. | `terraform >= 1.6.0`; `aws ~> 5.0`; `tls ~> 4.0` for GitHub cert lookup. | 10 | adapt-from-ref: provider constraints from `finance-mcp-v2-infra/infra/terraform/environments/dev/versions.tf:1-13` |
| `infra/modules/bootstrap/variables.tf` | Account bootstrap inputs. | `name_prefix`, optional `state_bucket_name`, `lock_table_name`, `force_destroy_state_bucket`, `state_retention_days`, `create_github_oidc_provider`, `tags`. | 65 | net-new, with state backend shape grounded by `finance-mcp-v2-infra/infra/terraform/environments/dev/versions.tf:15-20` |
| `infra/modules/bootstrap/main.tf` | Shared locals and account identity. | `data.aws_caller_identity.current`; bucket/table name locals; common tags. | 25 | net-new |
| `infra/modules/bootstrap/state.tf` | Secure Terraform state bucket. | `aws_s3_bucket`, public access block, versioning, SSE, lifecycle, TLS-only bucket policy. | 105 | adapt-from-ref concept: finance consumes S3 backend bucket/table at `finance-mcp-v2-infra/infra/terraform/environments/dev/versions.tf:15-20`; implementation is net-new |
| `infra/modules/bootstrap/locks.tf` | Terraform lock table. | `aws_dynamodb_table` with string hash key `LockID`, on-demand billing, PITR optional. | 30 | net-new |
| `infra/modules/bootstrap/oidc.tf` | Account-level GitHub OIDC provider. | `data.tls_certificate.github`; `aws_iam_openid_connect_provider` for `https://token.actions.githubusercontent.com`. | 45 | adapt-from-ref: finance OIDC provider lookup/create pattern at `finance-mcp-v2-infra/infra/terraform/modules/github_oidc/main.tf:1-16`; AWS docs require GitHub audience `sts.amazonaws.com` and scoped `sub` conditions |
| `infra/modules/bootstrap/outputs.tf` | Values consumers pass to env roots and CI roles. | `state_bucket_name`, `state_bucket_arn`, `lock_table_name`, `github_oidc_provider_arn`. | 35 | net-new |

## `network/`

Reusable VPC helper. Supports either creating a simple VPC or validating/re-emitting BYO VPC and subnet IDs. No fixed CIDRs, account IDs, or project names.

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `infra/modules/network/versions.tf` | Provider constraints. | `aws ~> 5.0`; no aliases. | 8 | net-new |
| `infra/modules/network/variables.tf` | Network contract. | `create_vpc`, `vpc_id`, `vpc_cidr`, `public_subnet_ids`, `private_subnet_ids`, `az_count`, `single_nat_gateway`, `tags`. | 80 | adapt-from-ref: finance no-create inputs at `finance-mcp-v2-infra/infra/terraform/modules/network/variables.tf:6-33` |
| `infra/modules/network/main.tf` | Locals and BYO data-source validation. | `data.aws_availability_zones`; when `create_vpc=false`, `data.aws_vpc.selected` and subnet data checks; locals for output IDs. | 55 | adapt-from-ref: finance AZ local at `finance-mcp-v2-infra/infra/terraform/modules/network/main.tf:1-8`; BYO validation is net-new |
| `infra/modules/network/vpc.tf` | Optional module-owned VPC. | `aws_vpc`, IGW, public/private subnets, NAT, route tables, associations. | 115 | adapt-from-ref: finance create path at `finance-mcp-v2-infra/infra/terraform/modules/network/main.tf:10-116` |
| `infra/modules/network/outputs.tf` | VPC/subnet outputs for edge and service. | `vpc_id`, `vpc_cidr`, `public_subnet_ids`, `private_subnet_ids`. | 35 | adapt-from-ref: pass-through outputs at `finance-mcp-v2-infra/infra/terraform/modules/network/outputs.tf:1-18` |

## `edge/`

Per-MCP edge stack: ALB, target group(s), listeners/rules, WAF, CloudFront. No service task definition, ECS service, or Route53 records. DNS stays in the composition lane.

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `infra/modules/edge/versions.tf` | Provider constraints for regional and global edge resources. | `aws ~> 5.0`; caller supplies `aws.us_east_1` provider when using CloudFront WAF/ACM. | 10 | adapt-from-ref: finance CloudFront/WAF module provider pins at `finance-mcp-v2-infra/infra/terraform/modules/cloudfront_alb/main.tf:1-8` and `finance-mcp-v2-infra/infra/terraform/modules/waf/main.tf:1-8` |
| `infra/modules/edge/variables.tf` | Shared edge, ALB, listener, and target-group inputs. | `name_prefix`, `vpc_id`, public/private subnet IDs, `vpc_cidr`, `origin_mode`, `container_port`, `health_check_path`, `certificate_arn`, `origin_verify_secret`, `target_groups`, `listener_rules`, `tags`. | 120 | adapt-from-ref: finance ALB inputs at `finance-mcp-v2-infra/infra/terraform/modules/alb/variables.tf:1-98`; adds listener-rule-extensible objects |
| `infra/modules/edge/waf_variables.tf` | WAF controls. | `enable_waf`, `waf_scope`, `waf_rate_limit`, `waf_common_rule_count_overrides`, `waf_enable_logging`, `waf_log_retention_days`, `waf_log_kms_key_id`. | 45 | adapt-from-ref: finance WAF inputs at `finance-mcp-v2-infra/infra/terraform/modules/waf/variables.tf:1-50` |
| `infra/modules/edge/cloudfront_variables.tf` | CloudFront viewer/origin inputs. | `enable_cloudfront`, `aliases`, `acm_certificate_arn`, `price_class`, access-log inputs, cache/origin request/response policy IDs, `origin_protocol_policy`, optional `vpc_origin_id`. | 60 | adapt-from-ref: finance CloudFront inputs at `finance-mcp-v2-infra/infra/terraform/modules/cloudfront_alb/variables.tf:1-101` |
| `infra/modules/edge/main.tf` | Cross-resource locals and validations. | Origin-mode booleans; selected ALB subnet IDs; default target group map; preconditions for public header vs VPC origin. | 45 | adapt-from-ref: finance origin-mode locals at `finance-mcp-v2-infra/infra/terraform/modules/alb/main.tf:1-5` and CloudFront locals at `finance-mcp-v2-infra/infra/terraform/modules/cloudfront_alb/main.tf:10-14` |
| `infra/modules/edge/alb.tf` | ALB, target groups, listeners, and extensible rules. | `aws_security_group.alb`, `aws_lb`, `aws_lb_target_group` for default/additional groups, HTTP/HTTPS listeners, shield header rules, `aws_lb_listener_rule.additional`. | 145 | adapt-from-ref: finance ALB SG/TG/listeners at `finance-mcp-v2-infra/infra/terraform/modules/alb/main.tf:7-280`; strip finance descriptions at `:9`, `:215`, `:219` |
| `infra/modules/edge/waf.tf` | CloudFront or regional WAF. | `aws_wafv2_web_acl`; managed CommonRuleSet, KnownBadInputs, IP reputation, rate limit; optional WAF log group and redacted fields. | 125 | adapt-from-ref: finance WAF rules/logging at `finance-mcp-v2-infra/infra/terraform/modules/waf/main.tf:10-155` |
| `infra/modules/edge/cloudfront.tf` | CloudFront distribution in front of ALB. | `aws_cloudfront_distribution`; default behavior for MCP HTTP methods; custom origin header or VPC origin; optional WAF ARN and logging. | 125 | adapt-from-ref: finance distribution, origins, header, behavior, cert at `finance-mcp-v2-infra/infra/terraform/modules/cloudfront_alb/main.tf:16-109` |
| `infra/modules/edge/outputs.tf` | Edge seam outputs. | `alb_dns_name`, `alb_zone_id`, `alb_arn`, `alb_arn_suffix`, `alb_security_group_id`, `default_target_group_arn`, `target_group_arns`, `http_listener_arn`, `https_listener_arn`, `waf_web_acl_arn`, `cloudfront_distribution_id`, `cloudfront_domain_name`, `cloudfront_hosted_zone_id`. | 80 | adapt-from-ref: finance ALB outputs at `finance-mcp-v2-infra/infra/terraform/modules/alb/outputs.tf:1-44`, WAF outputs at `finance-mcp-v2-infra/infra/terraform/modules/waf/outputs.tf:1-9`, CloudFront outputs at `finance-mcp-v2-infra/infra/terraform/modules/cloudfront_alb/outputs.tf:1-19` |

## `service/`

App-agnostic ECS Fargate service. The only edge coupling is `target_group_arn` and `alb_security_group_id`. No OAuth, database, adapter, finance, or project-specific environment variables are constructed here.

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `infra/modules/service/versions.tf` | Provider constraints. | `aws ~> 5.0`. | 8 | net-new |
| `infra/modules/service/variables.tf` | Service contract. | `name_prefix`, `aws_region`, `vpc_id`, `private_subnet_ids`, `alb_security_group_id`, `target_group_arn`, optional `cluster_arn`/`cluster_name`/`create_cluster`, `image`, `container_name`, `container_port`, `command`, `environment`, `secrets`, `cpu`, `memory`, `desired_count`, `health_check_command`, autoscaling inputs, egress CIDRs, tags. | 145 | adapt-from-ref: useful generic finance inputs at `finance-mcp-v2-infra/infra/terraform/modules/ecs_app/variables.tf:1-52`, `:174-190`, `:228-297`; strip finance vars at `:74-160` |
| `infra/modules/service/main.tf` | Locals and normalized maps. | Log group name; sorted `environment` list; sorted `secrets` list; selected cluster ARN/name locals. | 55 | adapt-from-ref: finance env/secrets normalization at `finance-mcp-v2-infra/infra/terraform/modules/ecs_app/main.tf:37-49`; do not copy forced env at `:4-35` |
| `infra/modules/service/cluster.tf` | Optional ECS cluster ownership. | `aws_ecs_cluster.this` when `create_cluster=true`; otherwise use passed cluster ARN/name. | 40 | adapt-from-ref: finance creates cluster unconditionally at `finance-mcp-v2-infra/infra/terraform/modules/ecs_app/main.tf:52-63`; make optional |
| `infra/modules/service/logs.tf` | Application log group used by task definition. | `aws_cloudwatch_log_group.app`; retention and KMS inputs. | 30 | adapt-from-ref: finance app log group at `finance-mcp-v2-infra/infra/terraform/modules/ecs_app/main.tf:65-73` |
| `infra/modules/service/iam.tf` | Execution and task roles. | Execution role, managed execution policy attachment, optional Secrets Manager/KMS read policy for injected secrets, task role, optional ECS Exec policy, optional extra task policy JSON. | 145 | adapt-from-ref: finance execution/task role and secret policy at `finance-mcp-v2-infra/infra/terraform/modules/ecs_app/main.tf:75-166`; omit exports-specific policy at `:168-211` |
| `infra/modules/service/sg.tf` | Task security group. | Ingress from ALB SG to container port; HTTPS egress; optional DNS/TCP/UDP egress; optional extra egress rules. | 70 | adapt-from-ref: finance task SG at `finance-mcp-v2-infra/infra/terraform/modules/ecs_app/main.tf:213-270`; strip finance descriptions and database-only defaults |
| `infra/modules/service/task.tf` | Fargate task definition. | `aws_ecs_task_definition`; ARM64 default; container definitions; env/secrets; awslogs; caller-supplied `health_check_command`. Default command uses `CMD` with Node, not shell/Python, for distroless compatibility. | 120 | adapt-from-ref: finance task definition at `finance-mcp-v2-infra/infra/terraform/modules/ecs_app/main.tf:272-324`; explicitly replace Python `CMD-SHELL` health check at `:308-312` |
| `infra/modules/service/service.tf` | ECS service attached to edge target group. | `aws_ecs_service`; desired count; deployment circuit breaker; network config; load balancer block with `target_group_arn`, `container_name`, `container_port`. | 95 | adapt-from-ref: finance ECS service and target group attachment at `finance-mcp-v2-infra/infra/terraform/modules/ecs_app/main.tf:326-369` |
| `infra/modules/service/autoscaling.tf` | Optional target tracking. | `aws_appautoscaling_target`; CPU and memory target tracking policies gated by `enable_autoscaling`. | 85 | net-new |
| `infra/modules/service/outputs.tf` | Service values for composition, observability, and CI. | `cluster_name`, `cluster_arn`, `service_name`, `service_arn`, `task_definition_arn`, `task_security_group_id`, `execution_role_arn`, `task_role_arn`, `task_role_name`, `cloudwatch_log_group_name`. | 70 | adapt-from-ref: finance ECS outputs at `finance-mcp-v2-infra/infra/terraform/modules/ecs_app/outputs.tf:1-49` |

Required health-check default:

- `health_check_command` default should be a list, not a shell string.
- Default shape: `["CMD", "node", "-e", "<http health probe using Node 22 fetch>"]`.
- Consumers can pass `[]` or `null` to omit a container health check if their image does not contain Node. The ALB target group health check remains in `edge`.

## `ecr/`

Generic immutable image repository.

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `infra/modules/ecr/versions.tf` | Provider constraints. | `aws ~> 5.0`. | 8 | net-new |
| `infra/modules/ecr/variables.tf` | Repository inputs. | `name_prefix`, optional `repository_name`, `scan_on_push`, `image_tag_mutability`, `kms_key_arn`, `lifecycle_policy_json`, `tags`. | 45 | adapt-from-ref: finance ECR inputs at `finance-mcp-v2-infra/infra/terraform/modules/ecr/variables.tf:1-22` |
| `infra/modules/ecr/main.tf` | Repository and optional policy. | `aws_ecr_repository`; immutable default; scan-on-push; optional KMS encryption; optional lifecycle policy. | 50 | adapt-from-ref: finance ECR repository at `finance-mcp-v2-infra/infra/terraform/modules/ecr/main.tf:1-20` |
| `infra/modules/ecr/outputs.tf` | Image repository outputs. | `repository_url`, `repository_arn`, `repository_name`. | 20 | adapt-from-ref: finance outputs at `finance-mcp-v2-infra/infra/terraform/modules/ecr/outputs.tf:1-9` |

## `observability/`

Alarms over service/edge outputs, plus optional extra log groups. The ECS app log group is owned by `service` because the task definition references it directly. **Audit records are structured stdout lines** emitted by app-src `core/audit.ts`; under the ECS `awslogs` driver they land in that same app log group, so this module creates **no** dedicated audit log group and needs **no** write-grant into the task role (G1 resolved, option a). A consumer who wants an isolated audit trail or different retention adds a CloudWatch **subscription or metric filter** on the app log group, keyed on the audit record shape — a consumer/ops concern, zero code change.

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `infra/modules/observability/versions.tf` | Provider constraints. | `aws ~> 5.0`. | 8 | net-new |
| `infra/modules/observability/variables.tf` | Alarm and optional-log-group inputs. | `name_prefix`, `environment`, `log_kms_key_id`, `extra_log_groups`, `ecs_cluster_name`, `ecs_service_name`, `alb_arn_suffix`, `target_group_arn_suffix`, `cloudfront_distribution_id`, alarm thresholds, `sns_topic_arns`, `tags`. (No `audit_log_group_name`/`audit_retention_days`/`task_role_name` — audit is stdout → app log group, G1 option a.) | 92 | net-new alarm inputs; finance audit inputs at `finance-mcp-v2-infra/infra/terraform/modules/observability/variables.tf:1-39` intentionally dropped |
| `infra/modules/observability/logs.tf` | Optional extra log groups only. | `aws_cloudwatch_log_group` over the optional `extra_log_groups` map; generic purpose tags. No dedicated audit group (G1 option a). | 30 | net-new; finance audit group at `finance-mcp-v2-infra/infra/terraform/modules/observability/main.tf:1-14` intentionally NOT adapted |
| `infra/modules/observability/alarms.tf` | CloudWatch alarms over service and edge metrics. | ECS CPU/memory, desired task count or running task floor, ALB 5xx, target health, CloudFront 5xx, WAF blocked-rate/log-delivery alarms where dimensions are supplied. | 125 | net-new |
| `infra/modules/observability/outputs.tf` | Observability outputs. | `alarm_names`, `alarm_arns`, `extra_log_group_names`. (No `audit_log_group_*` — G1 option a.) | 30 | net-new |

## `cicd_oidc/`

Consumer-repo GitHub Actions role. This is not the account bootstrap provider and not a Terraform plan/apply role. It is scoped to one GitHub org/repo and the concrete ECR/ECS resources passed in.

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `infra/modules/cicd_oidc/versions.tf` | Provider constraints. | `aws ~> 5.0`; `tls ~> 4.0` only if creating provider here for standalone use. | 10 | adapt-from-ref: finance OIDC module uses TLS for provider creation at `finance-mcp-v2-infra/infra/terraform/modules/github_oidc/main.tf:1-16` |
| `infra/modules/cicd_oidc/variables.tf` | Repo trust and deploy-scope inputs. | `name_prefix`, `role_name`, `github_org`, `github_repo`, `allowed_subjects`, `existing_provider_arn`, optional `create_github_oidc_provider`, `ecr_repository_arns`, optional ECS deploy scope (`ecs_cluster_arns`, `ecs_service_arns`, `ecs_task_definition_arns`, `ecs_pass_role_arns`), `tags`. | 95 | adapt-from-ref: finance OIDC inputs at `finance-mcp-v2-infra/infra/terraform/modules/github_oidc/variables.tf:1-53`; tighten ECS resource scope vs finance wildcard |
| `infra/modules/cicd_oidc/main.tf` | OIDC provider resolution and trust role. | Provider data/create; locals for allowed subjects; `aws_iam_role.github_actions`; trust policy with `aud=sts.amazonaws.com` and non-wildcard `sub` patterns. | 90 | adapt-from-ref: finance trust role at `finance-mcp-v2-infra/infra/terraform/modules/github_oidc/main.tf:23-59`; AWS IAM docs confirm GitHub `sub` scoping and `sts.amazonaws.com` audience |
| `infra/modules/cicd_oidc/policies.tf` | Least-privilege deploy policy. | ECR auth/push to passed repos; optional ECS describe/register/update only when ECS ARNs are supplied; `iam:PassRole` only to passed task/execution roles. | 125 | adapt-from-ref: finance ECR actions at `finance-mcp-v2-infra/infra/terraform/modules/github_oidc/main.tf:68-87`, ECS/passrole at `:88-105`; reduce `Resource="*"` where AWS permits |
| `infra/modules/cicd_oidc/outputs.tf` | Role outputs for workflow secrets/vars. | `role_arn`, `role_name`. | 20 | adapt-from-ref: finance outputs at `finance-mcp-v2-infra/infra/terraform/modules/github_oidc/outputs.tf:1-9` |

## Service To Edge ARN Seam

The seam is:

- `edge.outputs.default_target_group_arn` -> `service.var.target_group_arn`
- `edge.outputs.alb_security_group_id` -> `service.var.alb_security_group_id`
- `edge.outputs.target_group_arns[key]` -> future shared-edge `service` instances

`service` must not accept ALB DNS names, CloudFront IDs, WAF ARNs, listener ARNs, hostnames, origin secrets, certificates, or WAF settings. `edge` must not accept container image, environment, secrets, task CPU/memory, desired count, or task IAM policy. This keeps a future shared-edge root possible without rewriting `service`.

## Split Decisions

- `edge` is one published module, split internally because ALB, WAF, and CloudFront are separate resource families. The split avoids a 350-450 LOC `main.tf` while preserving a simple consumer surface.
- `service` is split into `cluster.tf`, `logs.tf`, `iam.tf`, `sg.tf`, `task.tf`, `service.tf`, and `autoscaling.tf` because the finance reference packed unrelated ECS, IAM, SG, task, and service resources into a 369 LOC `main.tf` (`finance-mcp-v2-infra/infra/terraform/modules/ecs_app/main.tf:1-369`).
- `bootstrap` is split into `state.tf`, `locks.tf`, and `oidc.tf` because state storage and identity provider lifecycle are account-level but operationally distinct.
- No planned `.tf` file exceeds 150 LOC. If implementation pushes a file above that, split by resource family before adding abstractions.
- `variables.tf` files stay cohesive unless they cross 150 LOC. `edge` already splits WAF and CloudFront variables because those options are meaningful as separate knobs.

## Imports And Dependency Notes

- `bootstrap` has no dependency on other modules. Outputs are consumed by environment roots and by `cicd_oidc` through `existing_provider_arn`.
- `network` has no module dependency. Outputs feed `edge.vpc_id`, `edge.public_subnet_ids`, `edge.private_subnet_ids`, and `service.private_subnet_ids`.
- `edge` depends only on VPC/subnet inputs and optional certificate/logging inputs. It outputs target group and ALB SG values for `service`, plus edge identifiers for `observability`.
- `service` depends on `edge.default_target_group_arn` and `edge.alb_security_group_id`; it outputs ECS identifiers, task roles, and log group names.
- `ecr.repository_url` is used by composition roots to build the digest-pinned `service.image` value. `ecr.repository_arn` feeds `cicd_oidc`.
- `observability` consumes `service.task_role_name`, `service.cluster_name`, `service.service_name`, `edge.alb_arn_suffix`, `edge.default_target_group_arn`, and `edge.cloudfront_distribution_id`.
- `cicd_oidc` consumes `bootstrap.github_oidc_provider_arn`, `ecr.repository_arn`, and optional `service.execution_role_arn`/`service.task_role_arn` for PassRole.

## Totals

| Module | File count | LOC est |
|---|---:|---:|
| `bootstrap/` | 7 | 315 |
| `network/` | 5 | 293 |
| `edge/` | 9 | 755 |
| `service/` | 11 | 868 |
| `ecr/` | 4 | 123 |
| `observability/` | 5 | 285 |
| `cicd_oidc/` | 5 | 340 |
| **Total** | **46** | **2,979** |

## Verification Status

- CONFIRMED: finance module contracts and LOC were read directly from `finance-mcp-v2-infra/infra/terraform/modules/`; reference LOC total is 2,215 across the existing modules.
- CONFIRMED: finance `network`, `ecr`, `waf`, `cloudfront_alb`, `observability`, and `github_oidc` have reusable generic bones, but comments/tags/names that mention finance must not be copied.
- CONFIRMED: finance `ecs_app` is not an acceptable source module for mcp-shell because it injects `FINANCE_*` environment (`finance-mcp-v2-infra/infra/terraform/modules/ecs_app/main.tf:4-35`), owns cluster creation unconditionally (`:52-63`), and uses Python `CMD-SHELL` health checks (`:308-312`).
- CONFIRMED: finance edge modules prove the ALB/CloudFront/WAF resource shapes, but not a shared-edge API. The new `edge` module adds target-group maps and listener-rule inputs.
- ASSUMPTION: Terraform provider remains AWS provider `~> 5.0` for Phase 1 to match the reference. Revisit only if implementation hits a provider feature requiring `~> 6.0`.
- ASSUMPTION: WAF logging to CloudWatch Logs remains acceptable for Phase 1; if centralized Firehose/S3 logging is required, keep that in `edge/waf.tf` and expose a destination input rather than creating a new module.
