# Lane A Architecture Teardown: `mcp-shell`

Scope note: this review intentionally does not verify SDK APIs because the lane brief says not to do Lane D work (`mcp-shell/briefs/laneA-architecture-teardown.md:4-6`). Existing-code claims below are cited from `finance-mcp-v3/src` and the review plan.

## Evidence Base

- CONFIRMED: The current v3 runtime is finance-specific. `app.ts` imports `createFinanceMcpRuntime` directly (`finance-mcp-v3/src/app.ts:6`) and constructs it with only `settings` (`finance-mcp-v3/src/app.ts:18`).
- CONFIRMED: The current MCP runtime imports finance business code (`financePing`) (`finance-mcp-v3/src/mcp/runtime.ts:5`) and registers `finance_ping` inline (`finance-mcp-v3/src/mcp/runtime.ts:22-29`).
- CONFIRMED: Auth middleware verifies Auth0 JWTs, extracts scope strings from both `permissions` and `scope` (`finance-mcp-v3/src/auth/jwt.ts:37`, `finance-mcp-v3/src/auth/jwt.ts:91-99`), and stores `auth` plus `principal` on Hono context (`finance-mcp-v3/src/auth/jwt.ts:56-60`).
- CONFIRMED: The principal is only `subject`, optional `clientId`, and a `Set<string>` of permissions (`finance-mcp-v3/src/auth/principal.ts:3-7`, `finance-mcp-v3/src/auth/principal.ts:19-23`).
- CONFIRMED: Discovery currently reads scopes from a static tool manifest (`finance-mcp-v3/src/auth/discovery.ts:5`, `finance-mcp-v3/src/auth/discovery.ts:42`, `finance-mcp-v3/src/auth/discovery.ts:71`), and that manifest advertises many finance tools (`finance-mcp-v3/config/tools_manifest.json:3-15`) while the runtime only registers `finance_ping` (`finance-mcp-v3/src/mcp/runtime.ts:22-29`).
- CONFIRMED: `/ready` currently returns `ready: true`; it does not call an adapter readiness hook yet (`finance-mcp-v3/src/health.ts:25-30`).
- CONFIRMED: The existing runtime test proves only server init, `listTools`, and `callTool` for `finance_ping` (`finance-mcp-v3/test/mcp/runtime.test.ts:8-29`).
- CONFIRMED: The plan wants a data-object `GovernedAdapter`, scope-gated capabilities, runtime registration, filtered list handlers, and read enforcement (`mcp-shell/REVIEW-CONTEXT.md:51-56`), with core never importing adapters and concrete adapter injection in `app.ts` (`mcp-shell/REVIEW-CONTEXT.md:87-91`).

## 1. `GovernedAdapter` Contract

Verdict: CHANGE.

Keep the data-object adapter shape, but the proposed contract is incomplete unless it has adapter identity, namespace rules, lifecycle, and a single normalized capability registry.

Why keep the data object:

- OPINION: A plain data object is the right base abstraction for this shell. It is easier to validate before registration than decorators, easier to compose than classes, and easier to test than module-load side effects.
- OPINION: A class-based adapter adds no useful boundary here unless there is real inheritance. Handlers can close over per-adapter dependencies without forcing the core to know about DB pools or clients.
- OPINION: Decorator registration, like framework-style auto-discovery, is the wrong default for governed MCP because startup validation must compare declarations, handlers, scope requirements, and discovery before exposing anything.
- OPINION: A builder can be useful ergonomically, but it should produce the same immutable `GovernedAdapter` object. The core should consume data, not a fluent mutable builder.

What breaks when UPS and Ramp arrive:

- RISK: Tool-name collision. Finance already uses a prefixed public tool name, `finance_ping` (`finance-mcp-v3/src/mcp/runtime.ts:22-23`), but a generic adapter example will naturally want names like `ping`, `status`, `query`, or `customer`. If one server can compose multiple adapters, collisions are guaranteed unless the contract has an adapter namespace and the registry validates final public names.
- RISK: Scope ownership collision. The current principal is just a `Set<string>` (`finance-mcp-v3/src/auth/principal.ts:19-23`). There is no type-level boundary preventing UPS from declaring `finance:pg:read` or two adapters from both declaring `read`.
- RISK: Per-adapter DB/client lifecycle. A plain handler map is fine if handlers close over dependencies, but the contract also needs `ready()` and `dispose()` or `stop()` semantics. Otherwise `/ready` either becomes a hard-coded app concern or the core starts learning adapter internals.
- RISK: Handler-map parity can drift from declarations. The plan calls for handler parity validation (`mcp-shell/REVIEW-CONTEXT.md:53`), but if the registry key is only `name`, it cannot distinguish `finance.status` from `ups.status` in a composed server.

Concrete fix:

- Add required `adapter.id`, `adapter.namespace`, `adapter.version`, and optional `adapter.displayName`.
- Store capability names as adapter-local names, then derive a public MCP name in one place, for example `${namespace}_${localName}`. Alternatively require every capability to provide a globally unique `publicName`, but still validate that it starts with the namespace.
- Add `declaredScopes` or `scopePrefix` ownership to the adapter. Startup must fail if a capability requires a scope outside the adapter-owned prefix or a shared global allowlist.
- Add lifecycle hooks at the adapter boundary: `ready(context)`, `dispose()`, and optionally `start()` if dependencies are async. Do not make DB pools part of core types.
- Normalize all capabilities into a single internal registry keyed by public name plus kind. The handler map can remain keyed by local capability id, but the runtime should only expose validated public names.

Namespace verdict:

- CHANGE: The contract needs an explicit namespace/id even if Phase 1 runs one adapter. It is cheap now and expensive after external clients depend on unqualified tool names.

## 2. `ScopeRequirement { anyOf, allOf }`

Verdict: CHANGE.

`{ anyOf, allOf }` is enough for coarse capability-level authorization, but it is not enough for real IAM-style data access unless the contract also supports exact declared-scope validation, per-request authorization, and enforcement at every MCP operation path.

What is enough:

- CONFIRMED: Current auth produces exact string scopes from Auth0 claims (`finance-mcp-v3/src/auth/jwt.ts:91-99`) and converts them to a `Set<string>` (`finance-mcp-v3/src/auth/principal.ts:19-23`). Exact string membership matches `anyOf/allOf` well.
- OPINION: Do not introduce wildcards or full policy language in Phase 1. Exact-scope checks are auditable and match the current JWT shape.

What is missing:

- RISK: Resource-instance gating is not represented. Example: `ups:customer:read` may allow reading one customer's shipment data but not another's. Static `anyOf/allOf` cannot express customer instance ownership because it does not see URI variables, tool args, tenant ids, or row-level claims.
- RISK: Hierarchical scopes are ambiguous. If a token has `finance:*`, does it satisfy `finance:pg:read`? The current code does not define hierarchy; it only stores strings (`finance-mcp-v3/src/auth/principal.ts:22`). If hierarchy is needed, expand it in a controlled authorization layer before evaluation, not inside random handlers.
- RISK: Undeclared required scopes are dangerous. The current static manifest already shows drift: discovery advertises scopes from `tools_manifest.json` (`finance-mcp-v3/src/config/toolsManifest.ts:19-20`) for tools not registered by the runtime (`finance-mcp-v3/src/mcp/runtime.ts:22-29`). In the shell, a scope required by a capability but not present in the adapter's declared scope set should fail startup.

Where deny-by-default must be enforced:

- KEEP: List filtering. Hidden capabilities should not be advertised to principals without the right scopes.
- KEEP: Call-time enforcement. If filtering is the only gate, a client can directly call a known hidden tool name. That is the main bypass.
- KEEP: Resource read enforcement. If tool calls are gated but resource reads are not, a caller can bypass tools and fetch protected data through `resources/read`.
- KEEP: Prompt get/render enforcement. Prompts can leak schemas, examples, data references, or operational instructions even without tool execution.
- KEEP: Template/list enforcement. Even listing protected resource templates can leak URI shapes or data model names.

Concrete fix:

- Require every non-public capability to declare a non-empty `ScopeRequirement`.
- Represent public capabilities explicitly, for example `visibility: "public"` or `scope: { public: true }`; do not treat missing scope as public.
- Add startup validation:
  - capability has an authorization declaration,
  - every required scope is declared by the adapter or shell-level shared scope registry,
  - empty `anyOf` and empty `allOf` do not accidentally pass,
  - unknown token scopes do not grant anything.
- Add an optional per-capability request policy hook: `authorize(ctx, request) -> ScopeRequirement | Decision`. Run it after args/URI parsing and before handler execution. This is the minimum escape hatch for tenant/customer/resource-instance checks without overbuilding a policy engine.
- Audit both list denials and call/read denials, but only call/read denials are security enforcement. List filtering is a UX and data-minimization layer, not an access-control boundary by itself.

## 3. Core/Adapter Dependency Rule

Verdict: KEEP, with boundary changes.

The one-way dependency rule is achievable, but not with the current v3 shape copied directly.

Current seam risk:

- CONFIRMED: Today `app.ts` imports a concrete finance runtime (`finance-mcp-v3/src/app.ts:6`) and constructs it (`finance-mcp-v3/src/app.ts:18`). That is acceptable in a composition root, but not in `core`.
- CONFIRMED: Today `runtime.ts` imports finance business code (`finance-mcp-v3/src/mcp/runtime.ts:5`) and registers the finance tool inline (`finance-mcp-v3/src/mcp/runtime.ts:22-29`). That is exactly the dependency the shell must remove.
- CONFIRMED: Today health has no adapter dependency and returns static readiness (`finance-mcp-v3/src/health.ts:25-30`). The plan's `/ready -> adapter.ready?.()` idea (`mcp-shell/REVIEW-CONTEXT.md:64`) is reasonable only if readiness is injected into health routes, not imported by core health from an adapter module.
- CONFIRMED: Discovery currently imports a global manifest loader (`finance-mcp-v3/src/auth/discovery.ts:5`) rather than receiving scope metadata from the runtime registry. That is a seam leak because discovery can diverge from actual registered capabilities.

Concrete fix:

- Make `src/app.ts` the composition root. It may import `src/adapters/example/index.ts`, create the adapter, validate it through core, and pass readiness into health routes.
- Keep `src/core/*` adapter-blind. Core may import only core contracts, settings, auth helpers, and SDK/Hono primitives.
- Make health accept `readiness: () => Promise<ReadyState>` rather than an adapter object. That prevents health from growing adapter-specific checks.
- Make discovery accept `scopesSupported` or a registry-derived manifest as an argument. Do not let `core/auth/discovery.ts` import a static manifest or adapter file.
- Keep adapter dependency resources private to the adapter. The handler closure can own a DB pool; core should only see handler functions and lifecycle hooks.

Package boundary:

- Verdict: CHANGE.
- OPINION: For Phase 1, keep it as a standalone repo with one npm package, but do not publish or split into a reusable external package until one real adapter consumes it. A published package before UPS/Ramp validation will freeze the wrong contract.
- OPINION: The final shape should support publishing `@sprintray/mcp-shell`, but Phase 1 should validate the boundary inside this repo first with the example adapter and tests.

## 4. Phase Boundary

Verdict: CHANGE.

The Phase 1 goal is coherent only if the example adapter proves the real governed surface. A single ping-style tool is not enough.

Why the current Phase 1 slice is not sufficient as stated:

- CONFIRMED: The plan says Phase 1 is "ready to receive" tools/prompts/resources with deny-by-default IAM gates and only a tiny example adapter (`mcp-shell/REVIEW-CONTEXT.md:13-15`).
- CONFIRMED: The existing v3 test proves only one tool can be listed and called (`finance-mcp-v3/test/mcp/runtime.test.ts:20-28`). That does not prove resources, prompts, deny-by-default, resource-read enforcement, prompt enforcement, adapter lifecycle, or namespace collision behavior.
- RISK: A toy adapter can validate TypeScript compilation and still fail on the first real backend because tenant/resource-instance auth, readiness, and dependency lifecycle were not exercised.

Minimum example adapter that proves the seam:

- One gated tool with input schema and a handler that receives a governed context.
- One denied-by-default negative tool fixture proving direct call denial even when list filtering hides it.
- One static resource with read enforcement.
- One prompt with argument handling and scope enforcement.
- One resource-template fixture only if Phase 1 claims resource-template support. Otherwise move templates to Phase 2.
- One fake adapter dependency, such as an in-memory repository with `ready()` and `dispose()`, to prove lifecycle without real business logic.
- One namespace-collision negative fixture, for example two adapters both declaring local `status`, proving public-name derivation and startup validation.
- One undeclared-scope negative fixture proving startup fails before serving traffic.

Phase 2 in disguise:

- CHANGE: External audit sinks are Phase 2. Structured JSON stdout for authorization decisions is Phase 1; pluggable sinks, queues, redaction policy engines, and retention controls are not.
- CHANGE: Resource templates are Phase 2 unless the example adapter and tests prove template read/list/call-time authorization in Phase 1. Do not carry `ResourceTemplateCapability` in the contract as untested surface.
- KEEP: Registry-derived discovery/manifest is Phase 1. A separate static `tools_manifest.json` should be killed because existing code already demonstrates drift risk (`finance-mcp-v3/config/tools_manifest.json:3-15` vs `finance-mcp-v3/src/mcp/runtime.ts:22-29`).
- CHANGE: A public machine-readable manifest endpoint is Phase 2 unless required by OAuth discovery. The internal registry read model is Phase 1.

## 5. Top Structural Risks

Verdict: CHANGE.

1. RISK: Split truth across declarations, handlers, discovery, and auth.
   - Failure scenario: discovery advertises a scope or capability that the runtime does not actually register, or a registered handler has no declared scope. Existing v3 already has a static manifest advertising many finance tools (`finance-mcp-v3/config/tools_manifest.json:3-15`) while runtime registers only `finance_ping` (`finance-mcp-v3/src/mcp/runtime.ts:22-29`).
   - Fix: build one validated registry from adapter declarations, derive discovery scopes and MCP registration from that registry, and fail startup on any declaration/handler/scope mismatch.

2. RISK: List filtering mistaken for authorization.
   - Failure scenario: a client with no visible `ups_customer_read` entry calls the known tool name directly, or reads a protected resource URI directly.
   - Fix: enforce scope checks inside every registered tool/prompt/resource handler wrapper. Treat list filtering as non-authoritative.

3. RISK: Missing namespace locks in a reusable shell.
   - Failure scenario: Finance, UPS, and Ramp each define local `status`; the second adapter overwrites or blocks the first, or clients bind to unstable names.
   - Fix: require `adapter.id` and `adapter.namespace`; derive public names consistently; validate uniqueness across all adapters before connecting the MCP server.

4. RISK: Adapter lifecycle leaks into core.
   - Failure scenario: `/ready` needs a DB pool, a queue client, and a remote n8n health check, so `core/health.ts` starts importing adapter-specific modules or settings.
   - Fix: define lifecycle hooks on the adapter contract and inject a readiness function into health routes. Core receives status, never adapter internals.

5. RISK: Phase 1 passes without proving governed MCP behavior.
   - Failure scenario: the example adapter has one happy-path tool and all tests pass, but the first real adapter fails on prompt auth, resource read auth, URI instance policy, or shutdown.
   - Fix: make the example adapter a full-surface acceptance fixture for tools, resources, prompts, lifecycle, collision failure, undeclared-scope failure, and direct-call denial.

## Ideal Standalone Repo Tree

```text
mcp-shell/
  AGENTS.md - Repo-local operating rules for shell work.
  README.md - What the shell is, how to run it, and how adapters plug in.
  REVIEW-CONTEXT.md - Planning context and review inputs.
  package.json - Single Phase 1 npm package, private until a real adapter consumes it.
  tsconfig.json - TypeScript build configuration.
  vitest.config.ts - Test runner configuration.
  eslint.config.js - Lint configuration.
  prettier.config.js - Formatting configuration.
  Dockerfile - Distroless production image for the shell server.
  .dockerignore - Keeps local/test/build noise out of Docker context.
  .gitignore - Keeps build output, env files, and local artifacts out of git.
  src/server.ts - Process entrypoint; loads settings, creates adapter, starts Hono.
  src/app.ts - Composition root; wires settings, adapter, runtime, auth, discovery, health.
  src/core/index.ts - Public exports for core contracts and runtime factory.
  src/core/types.ts - Public adapter, capability, principal, request context, and decision types.
  src/core/names.ts - Adapter namespace and public capability-name derivation rules.
  src/core/authorization.ts - Exact-scope authorization evaluation and denial explanations.
  src/core/registry.ts - Adapter validation and normalized capability registry.
  src/core/runtime.ts - MCP server construction from a validated registry.
  src/core/result.ts - Tool/resource/prompt result normalization helpers.
  src/core/audit.ts - Structured stdout audit events for authz decisions and handler outcomes.
  src/core/requestContext.ts - Request id, principal extraction, abort signal, and per-call context helpers.
  src/core/readiness.ts - Ready-state shape and lifecycle aggregation helpers.
  src/core/auth/jwt.ts - Auth0 JWT verification and Hono bearer middleware.
  src/core/auth/discovery.ts - OAuth/MCP discovery routes parameterized by registry scopes.
  src/core/auth/principal.ts - Principal construction from verified auth info.
  src/core/config/env.ts - Primitive env parsing helpers.
  src/core/config/settings.ts - Shell settings with neutral env names, not FINANCE_*.
  src/adapters/example/index.ts - Full-surface governed adapter fixture.
  src/adapters/example/store.ts - In-memory dependency used to prove lifecycle and readiness.
  test/app.test.ts - Hono route wiring tests for auth, discovery, health, and MCP path.
  test/core/authorization.test.ts - Exact-scope, anyOf/allOf, public, and denial tests.
  test/core/registry.test.ts - Handler parity, namespace, collision, and undeclared-scope tests.
  test/core/runtime.tools.test.ts - Tool list filtering and direct-call enforcement tests.
  test/core/runtime.resources.test.ts - Resource list/read enforcement tests.
  test/core/runtime.prompts.test.ts - Prompt list/get enforcement tests.
  test/core/readiness.test.ts - Adapter ready and lifecycle aggregation tests.
  test/auth/jwt.test.ts - Auth0 JWT verification and principal-scope mapping tests.
  test/auth/discovery.test.ts - Discovery scopes derived from registry, not static manifest.
  test/adapters/example.test.ts - Example adapter acceptance tests across all supported capability kinds.
  infra/terraform/environments/mcp-shell-dev/backend.tf - Remote state config for dev.
  infra/terraform/environments/mcp-shell-dev/providers.tf - AWS provider and default tags.
  infra/terraform/environments/mcp-shell-dev/variables.tf - Dev environment input contract.
  infra/terraform/environments/mcp-shell-dev/main.tf - Dev composition using existing modules.
  infra/terraform/environments/mcp-shell-dev/outputs.tf - Dev service, URL, ECR, and role outputs.
  infra/terraform/environments/mcp-shell-dev/dev.tfvars - Non-secret dev values.
  .github/workflows/ci.yml - Lint, typecheck, test, and build.
  .github/workflows/deploy-dev.yml - Build image, push, deploy ECS dev, and probe.
  .github/workflows/tf-plan.yml - Terraform plan on PR.
  .github/workflows/tf-apply.yml - Terraform apply on merge after review gates.
```

## Merge/Split/Kill Against Proposed Plan

- MERGE: `manifest.ts` into `registry.ts`. The manifest should be a read model of the validated registry, not a second source of truth. Existing v3 drift between `tools_manifest.json` and runtime registration is the warning case (`finance-mcp-v3/config/tools_manifest.json:3-15`, `finance-mcp-v3/src/mcp/runtime.ts:22-29`).
- SPLIT: proposed `types.ts` into `types.ts` plus `names.ts`. The public contract should stay readable, and namespace/public-name policy is important enough to test directly.
- MERGE: `requestId.ts` into `requestContext.ts`. Request id is not an architecture concept by itself; the core seam needs a governed per-call context containing request id, principal, auth info, signal, and adapter id.
- SPLIT: `runtime.ts` responsibilities across `registry.ts`, `authorization.ts`, `audit.ts`, and `runtime.ts`. The runtime should orchestrate MCP registration, not own validation and policy semantics.
- MOVE: `health.ts` out of core-owned adapter knowledge. Health routes should receive a readiness function from `app.ts`; they should not import or know concrete adapters.
- KEEP: `auth/jwt.ts`, `auth/discovery.ts`, and `auth/principal.ts` as core auth, but parameterize discovery with registry-derived scopes. Current discovery imports a static manifest (`finance-mcp-v3/src/auth/discovery.ts:5`), which should not survive the shell extraction.
- KILL: static `config/tools_manifest.json` as a hand-maintained authorization/discovery source. The plan's idea to derive launched scopes from adapter capabilities is correct, but it belongs in the registry, not a separate manifest module.
- CHANGE: `src/adapters/example/index.ts` cannot be a 60-line toy if it is the Phase 1 acceptance fixture. Keep business logic tiny, but cover tool, resource, prompt, lifecycle, denial, namespace, and undeclared-scope behavior.
