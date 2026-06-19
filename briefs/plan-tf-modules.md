LANE 3 — TERRAFORM MODULES plan (`infra/modules/`). READ FIRST: mcp-shell/PLAN-BRIEF.md, then
SYNTHESIS.md (infra distribution section) and review/laneC-infra-ci.report.md (the finance module
contracts it cites — adapt the GENERIC bones, strip finance).

SCOPE: only the reusable `infra/modules/` — fresh, finance-free, git-ref-consumable. NOT the env root,
examples, backend, or CI (Lane 4). NOT app code (Lanes 1/2).

Read the real finance modules in /Users/josepaz/Desktop/AI/finance-mcp-v2-infra/infra/terraform/modules/
to ground LOC and to see which inputs are generic vs finance-specific (strip the finance ones). Cite
file:line when you adapt.

DECIDE AND JUSTIFY the module decomposition first, then spec files. Key split decision: one combined
`edge` module (ALB+CloudFront+WAF) vs three separate `alb`/`cloudfront`/`waf` modules. Finance kept
them separate (modules/alb, modules/cloudfront_alb, modules/waf). Per the split discipline + the
shared-edge-later seam, recommend the decomposition with rationale.

Spec every module, and within each every `.tf` file (`main.tf`, `variables.tf`, `outputs.tf`,
`versions.tf`, and split files like `iam.tf`/`sg.tf`/`autoscaling.tf` where main.tf would exceed ~150
LOC). Modules to cover:
- `bootstrap/` — state S3 bucket + DynamoDB lock + GitHub OIDC provider (run once per account, local
  state then migrate).
- `network/` — reuse-existing-VPC via data sources OR create; BYO subnet IDs.
- `alb`/`cloudfront`/`waf` (or combined `edge` — your decision) — per-MCP edge; listener-rule-extensible.
- `service/` — ECS Fargate service + SG + autoscaling + log group; APP-AGNOSTIC: only image, port,
  cpu/mem, count, health_check_command, opaque `environment` + `secrets` maps; attaches to passed
  `target_group_arn`; optional `cluster_arn` reuse; Node/distroless health check (NOT the finance
  Python CMD-SHELL at modules/ecs_app/main.tf:308); no FINANCE_* anything.
- `ecr/`, `observability/` (log groups + audit group + alarms), `cicd_oidc/` (GitHub OIDC deploy role
  scoped to consumer repo + ECR + passrole).

For each .tf: path · purpose · key resources/variables/outputs · LOC est · net-new|adapt-from-ref(cite).
Include the module-decomposition decision + per-file split justification + the service↔edge ARN seam.

OUTPUT: /Users/josepaz/Desktop/AI/mcp-shell/plan/tf-modules.plan.md
