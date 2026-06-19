# mcp-shell — MASTER PLAN (file-level, all lanes synthesized)

Synthesis of four Codex planning lanes (`plan/app-src.plan.md`, `plan/app-test-tooling.plan.md`,
`plan/tf-modules.plan.md`, `plan/tf-composition.plan.md`), reconciled under the locked decisions in
`SYNTHESIS.md` and cross-checked against the four review reports in `review/`. This is the
authoritative build spec. No code is written yet.

---

## 1. What this is, in one paragraph

`mcp-shell` is a standalone, **finance-free**, reusable governed MCP server. The core is a wrapper that
takes one `GovernedAdapter` — a plain object declaring tools, resources, resource-templates, and prompts,
each carrying a `ScopeRequirement` — and serves it over Streamable HTTP with Auth0 JWT auth,
deny-by-default scope gating at every layer, structured audit, and OAuth discovery. A second governed MCP
(UPS, Ramp, …) is a second adapter handed to the same `createGovernedMcpRuntime`, with `core/` untouched.
The infra half is the same idea in Terraform: versioned git-ref modules (`bootstrap`, `network`, `edge`,
`service`, `ecr`, `observability`, `cicd_oidc`) plus a turnkey `examples/full-stack` starter an engineer
copies to stand up their own MCP. Phase 1 ships the wrapper, one **example adapter** as the live proof,
and the infra to deploy it.

**The one invariant the whole design rests on:** dependency direction is one-way. `src/core/**` never
imports `src/adapters/**`; `app.ts` is the only source file naming a concrete adapter. In Terraform,
`service` never learns it sits behind an ALB (it takes a `target_group_arn`); `edge` never learns what
image runs. Break either and the "transversal shell" claim is gone.

---

## 2. Reconciled totals

| Lane | Files | Hand-authored LOC | Note |
|---|---:|---:|---|
| App source (`src/`) | 25 | 1,749 | ~1,143 net-new governance, ~606 adapted-from-v3 |
| App tests + tooling + app CI + repo meta | 39 | 2,866 | excludes generated lockfile |
| — generated `package-lock.json` | 1 | ~4,200 | npm-owned, not hand-written |
| Terraform modules (`infra/modules/`) | 46 | 2,979 | mostly finance-stripped adapts; −1 file/−103 LOC from G1 (audit group + IAM grant dropped) |
| Terraform composition + distribution + infra CI + docs | 16 | 1,259 | starter root, CI, onboarding; −17 LOC from G1 |
| **Total (hand-authored)** | **126** | **8,853** | the real build surface |
| **Total (incl. generated lockfile)** | **127** | **~13,053** | |

Discipline held: **no hand-authored file exceeds 150 LOC** across all four lanes. The two files that
projected over (app `runtime.ts` ~235, TF `service/main.tf` ~369 in the finance reference) were both
decomposed by resource/method family — see §5.

---

## 3. Complete repository tree (both halves, one repo)

```text
mcp-shell/
  src/
    app.ts  server.ts                         # boot + composition root
    core/
      index.ts types.ts names.ts
      authorization.ts capabilityRegistry.ts
      runtime.ts requestContext.ts
      audit.ts requestId.ts toolResult.ts manifest.ts health.ts
      handlers/ listHandlers.ts toolHandler.ts resourceHandler.ts promptHandler.ts
      auth/     jwt.ts discovery.ts principal.ts
      config/   env.ts settings.ts
    adapters/
      example/  index.ts store.ts             # the Phase-1 live proof
  test/
    support/    authTransport.ts fixtures.ts stdout.ts
    acceptance/ direct-call-denied  duplicate-name-fails
                list-hides-without-scope  undeclared-scope-fails-startup   (*.test.ts)
    core/       (mirror of src/core, incl. auth/ config/, runtime split by kind)
    adapters/   example.test.ts
    app.test.ts
  infra/
    README.md
    modules/
      bootstrap/      (state.tf locks.tf oidc.tf …)
      network/        (vpc.tf …)
      edge/           (alb.tf waf.tf cloudfront.tf …)      # ALB+TG+listener+WAF+CloudFront, one module
      service/        (cluster.tf logs.tf iam.tf sg.tf task.tf service.tf autoscaling.tf …)
      ecr/  observability/  cicd_oidc/
    examples/
      full-stack/     (main.tf edge.tf service.tf observability.tf cicd.tf
                       variables.tf outputs.tf versions.tf providers.tf
                       terraform.tfvars.example README.md)
  .github/workflows/
    ci.yml deploy-dev.yml                      # app: lint/test/build, image build+push+handoff
    tf-plan.yml tf-apply.yml                   # infra: plan-on-PR, apply-on-merge
  docs/ consumer-onboarding.md
  .terraform-docs.yml
  Dockerfile  package.json  package-lock.json  tsconfig.json  vitest.config.ts
  eslint.config.js  prettier.config.js  .npmrc  .env.example
  .dockerignore  .gitignore  README.md  AGENTS.md  SYNTHESIS.md  MASTER-PLAN.md  plan/  review/
```

---

## 4. The four seams that hold the lanes together (coherence-verified)

Each seam is a contract that spans two lanes. I verified both sides name the same thing.

| # | Seam | Side A | Side B | Status |
|---|---|---|---|---|
| S1 | **Adapter contract** | `core/types.ts` `GovernedAdapter` (app-src) | `adapters/example/index.ts` + every test fixture | ✅ `id/namespace/version/declaredScopes/scopePrefix?/tools/resources/resourceTemplates?/prompts/ready?` consistent across app-src §types and app-test fixtures |
| S2 | **Scopes are adapter-derived** | `core/manifest.ts` `launchedScopes(adapter)` (app-src) | `auth/discovery.ts` `scopesSupported` + `tf-composition` discovery scopes | ✅ static `tools_manifest.json` killed in all three; no file-backed scope list anywhere |
| S3 | **service ↔ edge ARN seam** | `edge.outputs.default_target_group_arn` + `alb_security_group_id` (tf-modules) | `service.var.target_group_arn` + `service.tf` wiring (tf-composition) | ✅ identical seam, both lanes forbid `service` from taking ALB/CF/WAF inputs |
| S4 | **TF-owns-taskdef deploy** | `deploy-dev.yml` builds+pushes ECR, opens digest-bump PR, never `ecs update-service` (app-test) | `tf-apply.yml` apply-on-merge, digest-pin enforced (tf-composition) | ✅ handoff matches; both enforce digest-pinned `app_image` |

Naming consistency confirmed: the OIDC module is `cicd_oidc` in **both** tf-modules and tf-composition
(not the finance name `github_oidc`); env vars are `MCP_SHELL_*` in app-src settings, app-test
`.env.example`, and the Dockerfile; `container_name = "mcp-shell"` in the service composition.

---

## 5. Split decisions (why 127 files, none over 150 LOC)

- **App `runtime.ts`** (Lane B projected ~235 LOC, 12 internal fns) → **6 files**: `runtime.ts` (55, assembly)
  + `handlers/{listHandlers,toolHandler,resourceHandler,promptHandler}.ts` (split by MCP method family) +
  `requestContext.ts`. Forced by Lane D: filtered `*/list` must use low-level
  `mcp.server.setRequestHandler`, so each method family is its own cohesive handler.
- **App `names.ts`** added (35) — namespace + scope-prefix validation pulled out of `capabilityRegistry.ts`
  to keep the registry under ceiling and make the "undeclared-scope fails startup" gate directly testable.
- **TF `service/`** (finance packed 369 LOC into one `main.tf`) → **11 files** by resource family
  (`cluster/logs/iam/sg/task/service/autoscaling`).
- **TF `edge/`** = one published module, internally split `alb.tf` / `waf.tf` / `cloudfront.tf` (each ~125–145)
  so consumers import one module but maintainers edit small files. Rejected: three separate published
  `alb`/`cloudfront`/`waf` modules — exports CloudFront↔WAF↔ALB wiring boilerplate to every consumer.
- **TF `examples/full-stack/main.tf`** → split `main/edge/service/observability/cicd.tf`.
- **`package-lock.json`** (~4,200) stays one generated file — npm owns it, never hand-split.

---

## 6. Coherence audit — contradictions & gaps the per-lane plans could not see

These are the genuine cross-lane findings. Four are worth a decision before building.

**G1 — Audit sink double-definition. RESOLVED (option a).** `core/audit.ts` writes audit records
to **`process.stdout`** (app-src), which lands in the **app** CloudWatch log group owned by `service/logs.tf`.
The original plan *also* had `observability/logs.tf` create a **separate dedicated audit log group** + grant
the task role write access to it (tf-modules) — but the app never writes there, so the group stayed empty and
the IAM grant was dead. **Decision:** keep the single stdout → app-log-group sink, and **remove** the
dedicated audit group + IAM write-grant from `observability` (and from the `full-stack` starter). This also
drops an IAM coupling — `observability` no longer needs write access into the task role.
**The isolation seam is preserved without dead infra:** a consumer who needs a separate audit trail, different
retention, or export adds a CloudWatch **subscription or metric filter** on the app log group, keyed on the
audit record shape — an ops/consumer concern, no code change. Revisit a dedicated direct-PutLogEvents sink
only if a future adapter needs tamper-isolation the filter approach can't give.
Applied across: `tf-modules` (observability `logs.tf`/`variables.tf`/`outputs.tf` trimmed, `iam.tf` removed),
`tf-composition` (`full-stack/observability.tf`+`outputs.tf`), and `SYNTHESIS.md`. Net: −1 file, −120 LOC.

**G2 — No `examples/bootstrap/` starter root.** tf-modules ships a `bootstrap/` module and tf-composition's
onboarding doc tells the engineer to "run bootstrap with local state," but the only **example root** planned
is `full-stack`. A consumer has nothing to copy for the bootstrap step. **Add** a small
`infra/examples/bootstrap/` root (≈4 files, ~60 LOC: `main.tf` calling the module, `variables.tf`,
`outputs.tf`, `versions.tf` with **local** state). Low cost, closes the "step zero" gap.

**G3 — App CI vs infra CI both trigger on `main` push in one repo.** `deploy-dev.yml` and `tf-apply.yml`
both fire on push to `main`. Without path filters, an app-only PR also triggers `tf-apply` (and vice-versa).
**Add path filters:** `deploy-dev.yml` on `src/**`+`Dockerfile`+`package*.json`; `tf-apply.yml` on
`infra/**` (tf-plan already filters this way). Prevents double-fires and accidental applies.

**G4 — Phase-1 deploys the *example* adapter to a real dev URL.** The full-stack starter + `deploy-dev.yml`
will stand up CloudFront→ALB→ECS running `example_ping`/`example_status`/`example_summary`. That is the
**intended** proof (end-to-end incl. deploy), but it means the first live `mcp-shell` serves only the toy
surface. Confirm that's the Phase-1 acceptance target (it matches `SYNTHESIS.md`), and that no real adapter
is expected until Phase 2.

**Pre-requisites (not files, but blockers):**
- **ACM cert** for the chosen hostname must exist in **us-east-1** before apply. Per `SYNTHESIS.md`, the
  existing `*.sprintray-ai.com` cert does **not** cover `dev.mcp.sprintray-ai.com` — a cert must be issued first.
- **DNS is bring-your-own/manual** — no Route53 in any module; the CloudFront domain is an output the
  operator CNAMEs by hand.
- **Bootstrap before first apply** — state bucket + lock table + OIDC provider don't exist for a fresh repo.

No blocking contradictions found in the contract/type layer (S1), scope derivation (S2), the ARN seam (S3),
or the deploy handoff (S4) — those four are internally consistent across lanes.

---

## 7. Build order (dependency-driven, TDD per the test lane)

Eleven steps. Each app step writes the file **and** its test (the test lane mirrors src 1:1); the four
named acceptance fixtures come last in the app phase.

**App:**
1. **Repo skeleton + tooling** — `package.json`, `tsconfig`, `eslint`/`prettier`, `vitest`, `.gitignore`,
   `.dockerignore`, `.env.example`, `Dockerfile`, `.npmrc`. Establish `npm test` green-on-empty.
2. **Leaf contracts (no internal deps)** — `types.ts` → `names.ts` → `authorization.ts` → `toolResult.ts`
   → `requestId.ts` → `audit.ts`.
3. **Registry** — `capabilityRegistry.ts` (depends on types, names, authorization).
4. **Context + scopes** — `requestContext.ts`, `manifest.ts`.
5. **Handlers** — `handlers/{list,tool,resource,prompt}` (depend on registry, authorization, audit, context).
6. **Runtime assembly** — `runtime.ts`.
7. **Auth + config + health** — `auth/{principal,jwt,discovery}`, `config/{env,settings}`, `health.ts`.
8. **Example adapter** — `adapters/example/{store,index}` (the full-surface fixture).
9. **Boot + acceptance** — `app.ts`, `server.ts`; then the 4 acceptance fixtures + `app.test.ts`.
   Gate: `direct-call-denied`, `duplicate-name-fails`, `list-hides-without-scope`,
   `undeclared-scope-fails-startup` all green. **This is the Phase-1 app acceptance gate.**

**Infra (after app image builds & the acceptance gate is green):**
10. **Modules** — `bootstrap` → `network` → (`edge`, `service`, `ecr` in parallel) → `observability` →
    `cicd_oidc`. **G1 resolved** — `observability` owns alarms + optional extra log groups only (no audit group/grant).
11. **Composition + distribution** — `examples/bootstrap` (G2) + `examples/full-stack` → `tf-plan.yml`/
    `tf-apply.yml` (with G3 path filters) → `deploy-dev.yml`/`ci.yml` → `docs/consumer-onboarding.md` +
    terraform-docs. Then: bootstrap (local state) → issue ACM cert → `full-stack` init+apply → CNAME →
    image deploy via digest bump. **Phase-1 infra acceptance:** the example adapter answers over the live
    HTTPS URL with a valid Auth0 token, and is denied without scope.

---

## 8. Net-new vs adapt (where the real work is)

- **Genuinely net-new (the value):** the governance core — `types`, `names`, `authorization`,
  `capabilityRegistry`, the four `handlers`, `audit`, `requestContext`, `manifest` (~1,140 LOC) + the
  full-surface example adapter + the test suite that proves deny-by-default at every layer. Nothing
  off-the-shelf gives you adapter-scoped role-gating + audit on MCP.
- **Adapt-from-reference (mechanical, finance-stripped):** the auth/JWT/discovery/config substrate from
  finance-mcp-v3 (re-authored finance-free, neutral env), and ~5,000 LOC of Terraform that strips finance
  identity out of the v2-infra modules. Real but low-risk — the bones are proven; the work is decoupling.

The risk concentrates in the ~1,140 net-new governance LOC and the SDK low-level handler wiring (Lane D's
correction). That is where to spend review.

---

## 9. Status & next step

Plan is complete and internally coherent to file+LOC. **G1 (audit sink) is now resolved** in the plan
(single stdout sink; isolation via downstream filter). The rest are no longer decisions: **G2** (bootstrap
example) and **G3** (CI path filters) are mechanical files authored during the composition phase, **G4** is
already the intended Phase-1 acceptance target, and the three prereqs (us-east-1 ACM cert, manual DNS,
state/OIDC bootstrap) gate the first `terraform apply`, not scaffolding. Suggested next move: scaffold the
standalone repo and execute steps 1–2 (skeleton + leaf contracts) so the `GovernedAdapter` contract compiles
and the deny-by-default unit tests are green before anything else.
