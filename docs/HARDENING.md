# ECS Fargate hardening roadmap

## Purpose

The ECS Fargate baseline is ALB-only with plain environment-variable config. This roadmap is the path from that starter profile to the target-hardened topology shown in [docs/architecture.drawio](architecture.drawio), specifically the ★ deltas. All hardening stays behind variables, default off, so the starter path is unchanged.

## Gap inventory

| ID | Severity | Current state (file:line) | Why it matters |
|---|---:|---|---|
| G1 | High | WAF exists only under `var.enable_cloudfront_waf`, defaults to allow, and has no rules ([cloudfront-waf.tf:34-50](../deploy/ecs-fargate/cloudfront-waf.tf)). | Enabling WAF adds metrics/sampling only; it does not block common exploit payloads, bad IP sources, or floods. |
| G2 | Med | CloudFront/WAF is optional and default off ([variables.tf:122-126](../deploy/ecs-fargate/variables.tf)); dev/prod examples disable it ([dev.tfvars.example:21](../deploy/ecs-fargate/environments/dev.tfvars.example), [prod.tfvars.example:21](../deploy/ecs-fargate/environments/prod.tfvars.example)); README says ALB-only is default ([README.md:5-7](../deploy/ecs-fargate/README.md)). | Operators can reach nominal prod without target edge controls. |
| G3 | High | ALB is public ([alb.tf:1-7](../deploy/ecs-fargate/alb.tf)); ALB SG allows `0.0.0.0/0` on 80/443 ([security-groups.tf:6-20](../deploy/ecs-fargate/security-groups.tf)); CloudFront origin has no custom header ([cloudfront-waf.tf:60-72](../deploy/ecs-fargate/cloudfront-waf.tf)); HTTPS listener forwards all requests ([alb.tf:52-62](../deploy/ecs-fargate/alb.tf)). | Clients can bypass CloudFront and WAF by calling the ALB DNS name directly. |
| G4 | Med | ALB has no access logs ([alb.tf:1-13](../deploy/ecs-fargate/alb.tf)); CloudFront has no logging config ([cloudfront-waf.tf:52-102](../deploy/ecs-fargate/cloudfront-waf.tf)); WAF has metrics only ([cloudfront-waf.tf:45-49](../deploy/ecs-fargate/cloudfront-waf.tf)); only app/ECS logs exist ([logs.tf:1-8](../deploy/ecs-fargate/logs.tf)). | Incidents lose edge, WAF, and origin request evidence. |
| G5 | High | App config is plaintext env values ([locals.tf:20-34](../deploy/ecs-fargate/locals.tf)) injected through ECS `environment` ([ecs-task.tf:24](../deploy/ecs-fargate/ecs-task.tf)); task role only covers ECS Exec SSM Messages ([iam.tf:29-45](../deploy/ecs-fargate/iam.tf)). | Task definitions expose config values and there is no secret-config path. |
| G6 | Med | Task SG allows all HTTPS egress ([security-groups.tf:48-54](../deploy/ecs-fargate/security-groups.tf)); starter VPC routes all private egress through NAT ([network-create.tf:98-107](../deploy/ecs-fargate/network-create.tf)); no VPC endpoints exist ([network-create.tf:1-119](../deploy/ecs-fargate/network-create.tf)). | AWS API traffic depends on internet/NAT egress instead of VPC endpoints. |
| G7 | Med | Starter VPC creates two public and two private subnets ([network-create.tf:28-51](../deploy/ecs-fargate/network-create.tf)) but only one EIP/NAT in `public[0]` ([network-create.tf:53-74](../deploy/ecs-fargate/network-create.tf)) and one private route table to it ([network-create.tf:98-118](../deploy/ecs-fargate/network-create.tf)). | A single-AZ NAT failure can break egress for tasks in both private subnets. |
| G8 | Med | Container definition has image, ports, env, logs, and health check only ([ecs-task.tf:10-48](../deploy/ecs-fargate/ecs-task.tf)); no `user`, `readonlyRootFilesystem`, or Linux hardening options. | A container compromise gets a writable root filesystem and the image default user. |
| G9 | Med | ECS Exec is always enabled ([ecs-service.tf:10](../deploy/ecs-fargate/ecs-service.tf)); SSM Messages actions use `resources = ["*"]` ([iam.tf:29-45](../deploy/ecs-fargate/iam.tf)). | Break-glass shell access is always present and not gated by environment policy. |
| G10 | Med | ALB has no deletion protection ([alb.tf:1-13](../deploy/ecs-fargate/alb.tf)); CloudFront has no retain-on-delete ([cloudfront-waf.tf:52-102](../deploy/ecs-fargate/cloudfront-waf.tf)). | Accidental destroy/apply mistakes can remove production ingress. |
| G11 | Low | ALB idle timeout is 3600 seconds ([alb.tf:7](../deploy/ecs-fargate/alb.tf)) and documented for MCP streams ([README.md:107-110](../deploy/ecs-fargate/README.md)); CloudFront origin keepalive/read timeouts are 60 seconds ([cloudfront-waf.tf:64-71](../deploy/ecs-fargate/cloudfront-waf.tf)). | With CloudFront enabled, idle streams still need heartbeats below CloudFront's origin read timeout. |
| G12 | Med | Service is single-task ([ecs-service.tf:1-9](../deploy/ecs-fargate/ecs-service.tf)); README says deploys briefly drop in-memory sessions ([README.md:20-23](../deploy/ecs-fargate/README.md)); circuit breaker rollback exists ([ecs-service.tf:13-16](../deploy/ecs-fargate/ecs-service.tf)). | Circuit breaker is covered, but availability remains single-node until app/session state changes. |
| G13 | Low | Tags are supported by `var.tags` ([variables.tf:142-145](../deploy/ecs-fargate/variables.tf)), provider defaults ([providers.tf:4-15](../deploy/ecs-fargate/providers.tf)), and base locals ([locals.tf:11-18](../deploy/ecs-fargate/locals.tf)); single-env example only requires `Project` ([terraform.tfvars.example:31-33](../deploy/ecs-fargate/terraform.tfvars.example)). | Tag propagation exists, but ownership/environment/cost tag completeness is optional. |

## Remediation summary

| Gap | Add | Files | Operator input |
|---|---|---|---|
| G1 | Managed WAF rule groups, rate limit, and per-rule visibility. | `cloudfront-waf.tf`, `variables.tf`, tfvars examples, README | Optional rate threshold and anonymous-IP toggle. |
| G2 | Hardened prod examples with CloudFront/WAF enabled; keep starter default off. | `environments/prod.tfvars.example`, `terraform.tfvars.example`, README | CloudFront cert in `us-east-1` when enabled. |
| G3 | CloudFront origin secret header, ALB 403 default, forwarding listener rule, optional CloudFront prefix-list ingress. | `cloudfront-waf.tf`, `alb.tf`, `security-groups.tf`, `variables.tf`, outputs/docs | Header value, optional header name, optional prefix-list mode. |
| G4 | ALB, CloudFront, and WAF access logging. | `alb.tf`, `cloudfront-waf.tf`, `logs.tf`, `variables.tf`, examples/docs | Log bucket, bucket policy, WAF destination, retention/KMS choice. |
| G5 | `app_config_secret_arn`, ECS `secrets`, and scoped execution-role secret/KMS access. | `variables.tf`, `locals.tf`, `ecs-task.tf`, `iam.tf`, examples/docs | Pre-created Secrets Manager JSON secret ARN; optional CMK ARN. |
| G6 | Optional starter-VPC endpoints and endpoint SG for AWS APIs; keep NAT for Auth0 unless replaced. | `network-create.tf`, `security-groups.tf`, `variables.tf`, examples/docs | None for starter VPC beyond cost; BYO VPC supplies endpoint strategy. |
| G7 | `nat_gateway_mode` with `single` or `per_az` and per-AZ private routing. | `network-create.tf`, `variables.tf`, examples/docs | Cost acceptance for extra NAT gateways. |
| G8 | `container_user`, `readonly_root_filesystem`, and `enable_init_process`. | `ecs-task.tf`, `variables.tf`, examples/docs | Image/runtime validation, UID/GID, writable path needs. |
| G9 | `enable_ecs_exec`, conditional IAM, optional KMS for exec logs. | `ecs-service.tf`, `ecs-cluster.tf`, `iam.tf`, `variables.tf`, examples/docs | Prod break-glass policy; optional KMS key ARN. |
| G10 | ALB deletion protection and CloudFront retain-on-delete variables. | `alb.tf`, `cloudfront-waf.tf`, `variables.tf`, prod example/docs | Operator must disable intentionally before planned destroy. |
| G11 | CloudFront timeout variables only if useful; otherwise document and test heartbeat behavior. | `cloudfront-waf.tf`, README/tests/docs | App heartbeat interval or CloudFront quota decision. |
| G12 | No Terraform-only change; keep `desired_count = 1` until app transport/session state is externalized. | Future app/IaC design, not this root first | External session/transport design. |
| G13 | Optional `required_tag_keys` validation and hardened prod tags. | `variables.tf`, examples/docs | Organization tag key names. |

## Origin-lockdown decision

Option A is CloudFront secret custom-header plus an ALB listener rule. Land this first. It fits the current public ALB and CloudFront custom-origin shape, closes direct ALB bypass, stays reversible, and can sit behind `enable_origin_header_lockdown`. Add the CloudFront origin `custom_header`, make the ALB HTTPS default action a fixed 403, and forward only when the header matches. Add the CloudFront origin-facing managed prefix list to the ALB SG as defense in depth when practical. The header value will live in Terraform state, so mark it sensitive and rotate it, but do not treat it like a high-value application secret.

Option B is CloudFront VPC origins with a private ALB. Keep this as a later spike. It is stronger, but it changes ALB placement, CloudFront origin resources, security-group behavior, DNS/origin cutover, and rollback. It needs provider/resource support checks, region support checks, subnet capacity review, and a migration test.

## Sequenced plan

| Order | PR | Effort | Gate | Scope and dependency |
|---:|---|---:|---|---|
| 1 | `ecs-hardening-waf-rules` | S | Pure code | Add managed WAF groups and IP rate limiting under `enable_cloudfront_waf`. |
| 2 | `ecs-hardening-origin-header-lockdown` | M | Blocked on operator input | Add CloudFront header, ALB listener rule, and optional prefix-list SG restriction; depends on CloudFront enabled and `origin_verify_header_value`. |
| 3 | `ecs-hardening-secrets-manager-config` | M | Blocked on operator input | Add secret ARN mode, ECS `secrets`, and scoped execution-role policy; needs a per-env Secrets Manager JSON secret. |
| 4 | `ecs-hardening-access-logs` | M | Blocked on operator input | Add ALB, CloudFront, and WAF logging; needs log destinations and bucket policy choices. |
| 5 | `ecs-hardening-deletion-protection` | S | Pure code | Add ALB deletion protection and CloudFront retain-on-delete variables; prod example turns them on. |
| 6 | `ecs-hardening-nat-ha` | M | Blocked on operator input | Add `nat_gateway_mode` and per-AZ NAT routing; depends on cost acceptance. |
| 7 | `ecs-hardening-vpc-endpoints` | M | Blocked on operator input | Add starter-VPC endpoints and endpoint SG; best after secrets so Secrets Manager endpoint needs are known. |
| 8 | `ecs-hardening-container-exec` | M | Blocked on operator input | Add non-root/read-only/init options and `enable_ecs_exec`; depends on image validation and prod exec policy. |
| 9 | `ecs-hardening-streaming-docs` | S | Pure code | Document CloudFront 60-second origin timeout implication and MCP/SSE heartbeat verification. |
| 10 | `ecs-private-alb-vpc-origin-spike` | L | Blocked on operator input | Prototype CloudFront VPC origins/private ALB; do not block the first hardened target on this. |

## Cards

- `ECS-HARD-01` - WAF managed rules and IP rate limit under `enable_cloudfront_waf`.
- `ECS-HARD-02` - Origin header lockdown with ALB listener rule and optional prefix-list ingress.
- `ECS-HARD-03` - Secrets Manager app config injection and scoped IAM.
- `ECS-HARD-04` - ALB, CloudFront, and WAF request logging.
- `ECS-HARD-05` - ALB deletion protection and CloudFront retain-on-delete controls.
- `ECS-HARD-06` - Per-AZ NAT option for the starter VPC.
- `ECS-HARD-07` - VPC endpoints for ECR, logs, Secrets Manager, SSM Messages, KMS/STS, and S3.
- `ECS-HARD-08` - Container runtime hardening after image compatibility verification.
- `ECS-HARD-09` - Conditional ECS Exec and prod break-glass policy.
- `ECS-HARD-10` - CloudFront timeout and heartbeat verification for MCP streams.
- `ECS-HARD-11` - Optional required-tag validation and hardened prod example tags.
- `ECS-HARD-12` - Private ALB VPC origin spike.

## Not Terraform-fixable

G12 is single-node availability. The app owns process-wide in-memory MCP transport/session state, so Terraform cannot safely raise `desired_count` or switch to multi-node rollout semantics yet. Make the app transport stateless or externally backed first; that app work is out of scope for IaC hardening.
