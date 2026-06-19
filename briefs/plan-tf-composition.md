LANE 4 — TERRAFORM COMPOSITION + DISTRIBUTION plan. READ FIRST: mcp-shell/PLAN-BRIEF.md, then
SYNTHESIS.md (infra distribution section) and review/laneC-infra-ci.report.md (real env root +
backend + CI patterns it cites at finance-mcp-v2-infra environments/dev + .github/workflows/terraform.yml).

SCOPE: how the modules are COMPOSED and DISTRIBUTED — NOT the module internals (Lane 3), NOT app (1/2).
This is what makes the shell "ready to go" and givable to other engineers.

Read the real finance env root /Users/josepaz/Desktop/AI/finance-mcp-v2-infra/infra/terraform/environments/dev/
(main.tf, versions.tf, variables.tf, ci.tfvars) and .github/workflows/terraform.yml to ground patterns;
strip finance, make portable. Cite file:line when adapting.

Produce the definitive file plan for:
- `infra/examples/full-stack/` — THE turnkey starter env root an engineer copies. Files: `main.tf`
  (composes network+alb+cloudfront+waf+service+ecr+observability+cicd_oidc via git-ref module sources
  with semver), `variables.tf`, `outputs.tf`, `versions.tf` (PARTIAL backend `backend "s3" {}` — no
  baked bucket), `providers.tf` (aws + us_east_1 alias), `terraform.tfvars.example` (the ~10 values:
  project, region, vpc ids, hostname, us-east-1 acm arn, auth0 issuer/audience/jwks, image, github
  org/repo), `README.md` (5-step stand-up). Per-file purpose + LOC. Split main.tf if >150 LOC (e.g.
  `edge.tf`/`service.tf`/`cicd.tf`).
- Module source strategy: exact `source = "git::...//infra/modules/X?ref=vN"` form + how versioning/
  tagging works + how a consumer pins.
- Partial backend + `-backend-config` mechanics: what the consumer passes, the bootstrap→migrate flow.
- Infra CI for the shell's OWN repo: `.github/workflows/tf-plan.yml` (plan-on-PR, TF_PLAN_ENABLED gate)
  and `tf-apply.yml` (apply-on-merge, digest-pin enforced, OIDC apply role). Per-file purpose + LOC +
  required repo variables/secrets. Adapt the structure from finance terraform.yml but split plan/apply
  and strip finance role names.
- terraform-docs / docs surface: how input/output tables get generated per module + env root.
- A "consumer onboarding" doc file: the exact steps another engineer follows to stand up their MCP.

For each file: path · purpose · key contents · LOC est · net-new|adapt-from-ref(cite).

OUTPUT: /Users/josepaz/Desktop/AI/mcp-shell/plan/tf-composition.plan.md
