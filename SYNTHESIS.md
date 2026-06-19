# mcp-shell — reviewed Phase 1 build spec (synthesis of 4 Codex review lanes)

Source reviews (all cited, on disk): `review/laneA-architecture.report.md`,
`review/laneB-core-specs.report.md`, `review/laneC-infra-ci.report.md`, `review/laneD-sdk-verification.report.md`.

## Headline verdict

The plan is **sound and buildable**, with three corrections the reviews forced:

1. **SDK reality (Lane D, load-bearing):** filtered `tools/list` / `resources/list` / `prompts/list`
   is NOT a first-class `McpServer` feature. Per-request visibility via the high-level `enabled`
   toggle is global mutable state and unsafe under concurrency. `runtime.ts` MUST drop to the
   low-level `mcp.server.setRequestHandler(ListToolsRequestSchema, …)` over its own registry, and
   gate at call/read/get time too. Everything else assumed (AuthInfo→handler bridge via
   `@hono/mcp` `ctx.get("auth")`, `registerResource/Prompt`, `requestId`/`signal` in `extra`) is
   CONFIRMED real. Pinned: `@modelcontextprotocol/sdk@1.29.0`, `@hono/mcp@0.3.0`, `hono@4.12.25`.

2. **Contract gaps (Lane A):** add adapter **identity + scope ownership** (`id`, `namespace`,
   `version`); enforce **deny-by-default at every layer** (list is data-minimization, NOT the
   access boundary — call/read/get are); treat **missing scope as deny, never public**; **kill the
   static `tools_manifest.json`** (it already drifts from the runtime today) and derive scopes from
   the adapter. The example adapter's happy path is ~75 LOC, but the Phase-1 acceptance suite must
   include **negative fixtures**: direct-call-denied, undeclared-scope-fails-startup, duplicate-name-fails.

3. **Infra is NOT zero-edit (Lane C):** "reuse all 9 modules, zero module code" is **false**. The
   `ecs_app` module creates its own ECS cluster unconditionally, injects `FINANCE_*` env, and
   hardcodes a **Python** container health check incompatible with the Node distroless image. It
   needs backward-compatible edits before mcp-shell can deploy. Also a deploy-flow conflict with the
   zero-diff IaC standard (TF owns the taskdef pointer).

## Corrected app file table (Group A core + Group B example) — ~17 files, ~1,344 LOC

| File | LOC | Kind | Note |
|---|--:|---|---|
| `src/core/types.ts` | 125 | net-new | type-only SDK imports needed (plan's "imports nothing" relaxed). Add `id`/`namespace`/`version`. |
| `src/core/authorization.ts` | 75 | net-new | `satisfiesScopes`/`evaluateScopes`/`explainDenial`; empty req = deny; `anyOf`+`allOf` both must pass. |
| `src/core/capabilityRegistry.ts` | 135 | net-new | `validateAdapter` (dup names/URIs, empty-scope, missing-handler, bad template → throw); `visibleCapabilities`. |
| `src/core/audit.ts` | 100 | net-new | structured stdout; never throws; redacts token/cookie/secret keys; bounded depth. |
| `src/core/requestId.ts` | 8 | net-new | `newRequestId()` UUID fallback. |
| `src/core/runtime.ts` | 235 | rewrite of `src/mcp/runtime.ts` | low-level `setRequestHandler` for all list/call/read/get; wrap each with authz+audit; build ctx from `extra`. |
| `src/core/toolResult.ts` | 35 | move+diff | `toToolResult`/`errorResult`/`isCallToolResult`; pass-through existing CallToolResult; circular-safe. |
| `src/core/manifest.ts` | 38 | net-new (replaces `config/toolsManifest.ts`) | `launchedScopes(adapter)` derived from capabilities; delete JSON after discovery switch. |
| `src/core/health.ts` | 55 | move+diff | `/ready` calls `adapter.ready?.()`, 503 on reject; `/health` stays dep-free. |
| `src/core/config/settings.ts` | 95 | move+diff | genericize `MCP_SHELL_*` env with `FINANCE_*` fallback during migration; add `resourceName`. |
| `src/core/config/env.ts` | 41 | move as-is | generic already. |
| `src/core/auth/principal.ts` | 36 | move+diff | rename `Principal`→`GovernedPrincipal`, `permissions`→`scopes`. |
| `src/core/auth/jwt.ts` | 112 | move ~as-is | only import paths + principal type. |
| `src/core/auth/discovery.ts` | 110 | move+min-diff | take `scopesSupported` param (not file manifest) — required for adapter-derived scopes. |
| `src/app.ts` | 55 | diff | injects `deps.adapter ?? exampleAdapter`; passes `launchedScopes(adapter)` to discovery. Only file naming a concrete adapter. |
| `src/server.ts` | 14 | import-path diff | unchanged behavior. |
| `src/adapters/example/index.ts` | 75 | net-new | the GovernedAdapter literal: 1 gated tool + 1 resource + 1 prompt (Lane B wrote it in full). |

Net-new authorship ≈ 600 LOC; the rest moves under `core/` via re-export shims to keep tests green.

## Corrected infra/CI table (Group C) — modules REUSED w/ edits + new env root + CI

| File | LOC | Kind | Note |
|---|--:|---|---|
| `modules/network,ecr,cloudfront_alb,waf,observability,github_oidc` | (existing) | reuse | OK for a parallel service. `observability` owns alarms + optional extra log groups only — audit is stdout → the app log group (G1 option a), no dedicated audit group. |
| `modules/alb` | (existing) | reuse-new-ALB | no shared-listener/host-routing var → mcp-shell gets its OWN ALB. |
| `modules/ecs_app` | +~60 | **edit (backward-compat)** | add `cluster_arn`+`create_cluster`, generic `environment` map (drop forced `FINANCE_*`), `health_check_command` (Node, not Python), and `lifecycle ignore_changes=[task_definition]` IF direct deploy chosen. |
| `environments/mcp-shell-dev/backend.tf` | 8 | new | reuse existing state bucket/lock, key `env/mcp-shell-dev/core/terraform.tfstate`. |
| `environments/mcp-shell-dev/providers.tf` | 32 | new | aws + `aws.us_east_1` alias for CF/WAF/ACM. |
| `environments/mcp-shell-dev/main.tf` | 190 | new | module composition; reuse existing VPC (`create_vpc=false`); new CF distro for `dev.mcp.sprintray-ai.com`. |
| `environments/mcp-shell-dev/variables.tf` | 120 | new | shell names, no finance DB vars. |
| `environments/mcp-shell-dev/outputs.tf` | 45 | new | ECR/ECS/CF/role ARNs. |
| `environments/mcp-shell-dev/ci.tfvars` | 70 | new | digest-pinned image, dev VPC IDs, Auth0, `NoUserAgent_HEADER` count override; NO secrets. |
| `environments/ci/*` | +20–40 | edit | add `env/mcp-shell-dev/core` to `state_key_prefixes`; widen role-name prefix (today both finance-only). |
| app `.github/workflows/ci.yml` | 55 | new | Node 22, fmt/lint/typecheck/test/build. |
| app `.github/workflows/deploy-dev.yml` | 110 | new | build+push arm64 to ECR → (see deploy-flow decision). probes `/health`,`/ready`,PRM,401-challenge. |
| infra `.github/workflows/tf-plan.yml` | 105 | new/split | plan-on-PR, gated `TF_PLAN_ENABLED`. |
| infra `.github/workflows/tf-apply.yml` | 85 | new/split | apply-on-merge, digest-pin enforced. |

ACM: existing `*.sprintray-ai.com` cert does NOT cover `dev.mcp.sprintray-ai.com`; need an us-east-1
cert for `dev.mcp.sprintray-ai.com` or `*.mcp.sprintray-ai.com`. No Route53 in TF — DNS is manual.

## Decisions — LOCKED (2026-06-18)

**Governing principle (Jose):** `mcp-shell` is a **fresh, finance-free** repo — *the* shell for MCPs,
nothing else. If anything links this folder to finance, it does not belong here. finance-mcp-v3 is a
**reference to read**, NOT a parent to extract from.

- **D1 — Namespace:** add `id`/`namespace`/`version` + scope-prefix validation to the contract NOW;
  defer multi-adapter-on-one-server composition + `${ns}_${name}` derivation to Phase 2.
- **D2 — Deploy flow:** TF-owns-taskdef. Image deploy = bump digest-pinned `app_image` → infra PR →
  apply. App CI only builds+pushes to ECR. (Matches the zero-diff IaC standard.)
- **D3 — ecs module:** do NOT edit or fork finance's `ecs_app`. **Author a fresh generic ECS module**
  inside `mcp-shell/infra/` (Node/distroless health check, generic `environment` map, optional
  `cluster_arn` reuse) from scratch. Same for ALL infra: the shell owns its modules, state bucket,
  ECR, CI-IAM. No `finance-mcp-v2-infra` `source =` references.
- **D4 — Repo:** standalone `mcp-shell` repo; private npm package; do not publish until adapter #2.
  Infra lives INSIDE this repo (`mcp-shell/infra/`), not in the finance infra repo.
- **D5 — strictAcceptHeader:** default false (broad client compat incl claude.ai) unless a probe
  shows claude.ai sends both `application/json` + `text/event-stream`.

## Infra distribution model — LOCKED (2026-06-18)

**Consumers:** engineers who can write a little Terraform → **Model A (versioned referenceable
modules + a starter env root)**. Not a no-TF platform (Model C) for Phase 1.

**Edge isolation:** **full stack per MCP** (each deployment owns its ALB + CloudFront + WAF +
cluster) — "ready to go," max isolation, simplest modules. *May move to a shared edge later*, so the
design must not foreclose it.

**The no-regret seam that keeps "change later" open:** split `service` (ECS+SG+autoscaling, attaches
to a passed `target_group_arn`) from `edge` (ALB+TG+listener+CloudFront+WAF). The default `examples/`
root composes both into one full stack. A future shared-edge root instantiates `edge` ONCE and calls
`service` N times against added listener rules — no module rewrite, because `service` never assumes it
owns the ALB. (Finance already wires `target_group_arn = module.alb.target_group_arn`,
`dev/main.tf:131` — we keep that seam and make `edge` listener-rule-extensible.)

### Module layout (`mcp-shell/infra/`, all fresh + finance-free)

| Module | Role | Distribution note |
|---|---|---|
| `bootstrap/` | one-time per AWS account: state S3 bucket + DynamoDB lock + GitHub OIDC provider | local state → migrate; the chicken-and-egg finance assumes away |
| `network/` | reuse existing VPC via data sources OR create | BYO-VPC inputs, no SprintRay IDs |
| `edge/` | ALB + target group + listener (+rules) + CloudFront + WAF | per-MCP full stack; listener-rule-extensible for future shared edge |
| `service/` | ECS Fargate service + SG + autoscaling + log group | **app-agnostic**: image, port, cpu/mem, count, `health_check_command`, opaque `environment` + `secrets` maps; attaches to passed `target_group_arn`; Node/distroless |
| `ecr/` | image repo | generic `name_prefix` |
| `observability/` | alarms + optional extra log groups (audit is stdout → app log group, no dedicated audit group) | generic |
| `cicd_oidc/` | GitHub OIDC role scoped to consumer repo + ECR + passrole | consumer org/repo as inputs |

### Distribution mechanics (what makes it givable, all absent in finance)

- Module sources by **git ref + semver tags** (`?ref=v1.0.0`), not `../../modules` relative paths.
- **Partial backend** (`backend "s3" {}` + `-backend-config` at init) — each consumer owns state.
- `examples/full-stack/` = the turnkey starter: ~10 tfvars (project, region, VPC IDs, hostname,
  us-east-1 ACM ARN, Auth0 issuer/audience/JWKS, image, github org/repo) → one `apply` → live MCP.
- terraform-docs input/output tables + README "stand up your own MCP in 5 steps."
- Consumer flow: bootstrap once → copy `examples/full-stack` → set tfvars → `init -backend-config`
  + `apply` → wire adapter image via TF-owns-taskdef (bump digest-pinned `image` var → apply).

### Consequence of the clean break (vs the reviewed plan)

- **settings.ts:** pure `MCP_SHELL_*` env — DROP the `FINANCE_*` fallback Lane B proposed (that only
  made sense for in-place extraction).
- **Auth code:** `jwt.ts` / `discovery.ts` / `principal.ts` / `env.ts` are generic in *function* but
  finance-*named* in v3. Re-author them in mcp-shell with neutral naming — copy the logic, not the labels.
- **Infra cost goes UP:** Lane C's "reuse 9 modules" saving is intentionally forgone. The shell needs
  its own subset — `network` (reuse-existing-VPC via data sources), `ecr`, `alb`, `cloudfront_alb`,
  `waf`, `observability`, `ecs` (fresh generic), `github_oidc` — authored finance-free. ~+1,500–2,000
  LOC of fresh Terraform vs reusing. This is the deliberate price of a decoupled shell.
- **State + CI-IAM:** own S3 state bucket + lock table + OIDC roles bootstrapped for `mcp-shell`,
  not finance's.

## Phase-1 acceptance gate (what "done" must prove — Lane A)

Tools/resources/prompts each: visible-with-scope, hidden-without; **direct call/read/get denied
without scope even when hidden**; undeclared-scope **fails startup**; duplicate-name **fails startup**;
audit emits one allow/deny record per guarded op with args redacted. Run against `dev.mcp.sprintray-ai.com`.
