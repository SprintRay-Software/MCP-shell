You are a platform/DevOps engineer validating and specifying the infra + CI for `mcp-shell`.
READ FIRST: /Users/josepaz/Desktop/AI/mcp-shell/REVIEW-CONTEXT.md.

YOUR LANE: Terraform + GitHub Actions (Group C) only. Do NOT touch app-code design (Lanes A/B/D).

The plan claims mcp-shell can deploy by REUSING the 9 existing modules in
/Users/josepaz/Desktop/AI/finance-mcp-v2-infra/infra/terraform/modules/ with only a new environment
root — zero new module code. VERIFY this by actually reading each module's variables.tf / main.tf /
outputs.tf and the existing environments/dev root.

Answer:
1. For EACH of the 9 modules (network, alb, cloudfront_alb, ecr, ecs_app, waf, observability,
   exports_bucket, github_oidc): does its current input contract support a second/parallel service
   (mcp-shell-dev) without edits? List any module that needs a new variable or is hardcoded to finance.
   Cite the variable block file:line.
2. Can mcp-shell-dev REUSE the existing VPC/subnets/cluster via data sources, or does it need its own
   network module instance? What about the ALB — shared listener with host-based routing, or a new ALB?
   What about CloudFront — new distribution for dev.mcp.sprintray-ai.com? Give the concrete answer from
   reading the dev root.
3. State backend: what's the existing S3/Dynamo backend config and what key should mcp-shell-dev use?
   Cite the backend.tf you read.
4. Spec the new `environments/mcp-shell-dev/` root file-by-file (main.tf module calls with real input
   names from step 1, variables.tf, outputs.tf, backend.tf, providers.tf, tfvars). Give realistic LOC
   and the actual module source paths.
5. Spec the CI: app-repo `ci.yml` + `deploy-dev.yml` (OIDC role from github_oidc module — read its
   outputs for the role ARN pattern; ECR push; taskdef render; ecs update-service; post-deploy probes),
   and infra-repo `tf-plan.yml` + `tf-apply.yml` (plan-on-PR/apply-on-merge, matching Jose's IaC
   standard: zero-diff per env, apply-on-merge, plan-on-PR). Note any required gh repo variables.
6. WAF caution: the prod WAF has a known precondition fork (NoUserAgent count override vs scoped re-block
   gate). Does mcp-shell-dev inherit this risk? How should dev WAF be configured (count mode)?
7. Naming caution: a recent audit found pervasive env MISNAMING (e.g. odoo-etl-dev is actually prod
   data). Recommend names for mcp-shell resources that say what they ARE (real dev). Should the env be
   named mcp-shell-dev or finance-mcp-v3-dev? Note the tradeoff (shell is meant to be multi-tenant).

OUTPUT: write to /Users/josepaz/Desktop/AI/mcp-shell/review/laneC-infra-ci.report.md
Include a per-file infra/CI table (file · LOC · new|reuse). Cite file:line for every module-contract
claim. CONFIRMED vs RISK. Flag any "reuse" claim that's actually false.
