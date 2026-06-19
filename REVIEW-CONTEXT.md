# mcp-shell — review context (self-contained)

## What this is

We are designing **`mcp-shell`**: a reusable, governed **MCP server wrapper** (the "shell"). It is the
transversal substrate that lets us stand up *multiple* governed MCP servers (finance, UPS, Ramp, …) by
plugging in **tools, prompts, and resources** as a per-backend *adapter* — without rewriting the auth,
transport, scope-gating, audit, or deploy machinery each time.

This folder (`~/Desktop/AI/mcp-shell/`) is the NEW HOME for the shell. It does not yet contain the shell
code — your job is to scrutinize the plan below and produce a precise, buildable per-file spec for it.

**Phase 1 scope (what "done" means):** a wrapper that is *ready to receive* tools/prompts/resources,
with **deny-by-default scope (IAM) gates** for each, plus the **infra + CI** to deploy it to dev. No
finance business logic — only a tiny **example adapter** proving the seam end-to-end.

## Stack (fixed — do not re-litigate)

- TypeScript on `@modelcontextprotocol/sdk` + `hono` + `@hono/node-server` + `@hono/mcp`.
- Auth: Auth0 JWT (RS256, JWKS), bearer challenge, OAuth discovery (.well-known). Already working in v3.
- Deploy target: AWS ECS Fargate behind CloudFront→ALB, distroless image, dev hostname
  `dev.mcp.sprintray-ai.com`. Reuse the existing Terraform module library (see below).

## Source material you MUST read (read the real code, do not trust this doc blindly)

1. **`~/Desktop/AI/finance-mcp-v3/`** — the existing v3 scaffold the shell is extracted FROM. Today it has:
   - `src/app.ts` (Hono factory, ~32 LOC), `src/server.ts` (~13)
   - `src/auth/jwt.ts` (~110, Auth0 verify + bearerAuth middleware), `src/auth/discovery.ts` (~104,
     .well-known routes), `src/auth/principal.ts` (~28)
   - `src/config/env.ts` (~41), `src/config/settings.ts` (~69), `src/config/toolsManifest.ts` (~35)
   - `src/health.ts` (~31), `src/mcp/runtime.ts` (~32, registers `finance_ping` INLINE — this is the
     thing we are generalizing), `src/mcp/toolResult.ts` (~11), `src/tools/ping.ts` (~10)
   - `package.json`, `Dockerfile` (distroless multi-stage), `tsconfig.json`, `vitest.config.ts`, `test/`
   - **Verify every claim about this code by reading it.** Note where my LOC or API assumptions are wrong.
2. **`~/Desktop/AI/finance-mcp-v3/node_modules/@modelcontextprotocol/sdk/`** and
   **`.../node_modules/@hono/mcp/`** — the ACTUAL installed SDK. Verify the real API surface
   (McpServer methods, registerTool/registerResource/registerPrompt signatures, how to install custom
   list/read handlers, StreamableHTTPTransport, AuthInfo type). This is where plausible-but-wrong
   assumptions hide. Cite file:line from the .d.ts files.
3. **`~/Desktop/AI/finance-mcp-v2-infra/infra/terraform/`** — the proven Terraform stack. Modules:
   `network, alb, cloudfront_alb, ecr, ecs_app, waf, observability, exports_bucket, github_oidc`.
   Environment roots: `environments/{ci,dev,prod}` (each ~4 .tf files). Read the module `variables.tf`
   to learn each module's real input contract.

## THE PROPOSED PLAN (under review)

### Group A — wrapper core (`src/core/`)

| File | LOC est | Contents | Imports |
|---|---|---|---|
| `types.ts` | ~120 | Contracts: `GovernedAdapter`, `ToolCapability`/`ResourceCapability`/`ResourceTemplateCapability`/`PromptCapability`, `ScopeRequirement {anyOf, allOf}`, `GovernedPrincipal`, `GovernedAdapterContext {principal, authInfo, requestId, signal}`, `CapabilityKind`. Pure types. | nothing |
| `authorization.ts` | ~90 | `satisfies(scopes:Set, req:ScopeRequirement):boolean` deny-by-default; `explainDenial()`. | types |
| `capabilityRegistry.ts` | ~130 | `validateAdapter(adapter)` (handlers↔declared parity, unique names); `visibleCapabilities(adapter, principal)` for `*/list` filtering. | types, authorization |
| `audit.ts` | ~110 | `auditEvent({subject, capability, requiredScopes, decision, requestId, latencyMs, error?})` → structured JSON stdout; arg redaction. | types |
| `requestId.ts` | ~30 | `newRequestId()`. | nothing |
| `runtime.ts` | ~200 | `createGovernedMcpRuntime(adapter, settings)`: validate → build McpServer → register each capability wrapped with authz+audit → install FILTERED list handlers + read enforcement → return `{mcp, transport}`. | types, authorization, capabilityRegistry, audit, requestId, toolResult |
| `toolResult.ts` | ~30 | `toToolResult(value)`, `errorResult(code,msg)`. (exists at 11) | SDK types |
| `manifest.ts` | ~50 | `launchedScopes()` for discovery — SIMPLIFICATION PROPOSED: derive scopes from adapter capabilities, drop tools_manifest.json. (exists at 35) | types |
| `auth/jwt.ts` | ~110 | exists as-is, moves under core/auth/ | settings, discovery, principal |
| `auth/discovery.ts` | ~104 | exists as-is | settings, manifest |
| `auth/principal.ts` | ~40 | exists | sdk |
| `config/env.ts` | ~41 | exists as-is | nothing |
| `config/settings.ts` | ~80 | exists at 69, +knobs | env |
| `health.ts` | ~40 | `/health`, `/ready`→`adapter.ready?.()` | hono, types |

Boot shell: `app.ts` (~40, injects adapter — only file naming a concrete adapter), `server.ts` (~15).

### Group B — example adapter (proves "ready to receive")

| File | LOC | Contents |
|---|---|---|
| `src/adapters/example/index.ts` | ~60 | One `GovernedAdapter` with ONE gated tool + ONE resource + ONE prompt, each with a `ScopeRequirement`. The acceptance fixture proving tools+prompts+resources+gating end-to-end. |

### Group C — infra (NEW env root reusing the 9 modules) + CI

| File | LOC | Contents |
|---|---|---|
| `environments/mcp-shell-dev/main.tf` | ~180 | module blocks: ecr, ecs_app, alb, cloudfront_alb, waf(count), observability, github_oidc; reuse existing VPC via data sources (no new network); exports_bucket deferred |
| `.../variables.tf` | ~60 | image_tag, hostname, auth audience/issuer, scopes, cpu/mem, desired_count |
| `.../outputs.tf` | ~30 | service name, CF domain, ECR url, role ARNs |
| `.../backend.tf`+`providers.tf` | ~25 | S3 state key, region, default tags |
| `.../*.tfvars` | ~30 | concrete dev values |
| `.github/workflows/ci.yml` (app) | ~80 | PR: lint→typecheck→test→build |
| `.github/workflows/deploy-dev.yml` (app) | ~90 | merge: OIDC→build/push ECR→render taskdef→ecs update→wait→probes |
| `tf-plan.yml`+`tf-apply.yml` (infra) | ~130 | plan-on-PR / apply-on-merge |

### Interconnection invariant (THE point)

`core/*` imports only `types.ts` + `settings.ts`, NEVER `adapters/*`. The adapter is a plain data object
(capability declarations + handler map) constructed in `app.ts` and PASSED IN. New server = new adapter
file, core untouched. Infra mirrors it: `modules/*` = reusable core, `environments/<x>/` = composition.

### Totals claimed

App ~17 files ~1,290 LOC (~600 net-new across types/authorization/capabilityRegistry/audit/requestId).
Infra ~9 files ~625 LOC reusing 9 modules (zero new module code). Grand total ~26 files ~1,900 LOC.

## House rules for your review

- Read-only. Do NOT modify any repo. Write ONLY your report to the path your brief names.
- Cite file:line for every claim about existing code or the SDK. "I assume" is banned — verify.
- Distinguish CONFIRMED (you read it) from RISK (you couldn't verify) from OPINION.
- Be adversarial about the design but concrete about the fix. No vague "consider refactoring."
