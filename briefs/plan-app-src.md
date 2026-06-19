LANE 1 — App SOURCE plan (`src/`). READ FIRST: mcp-shell/PLAN-BRIEF.md (shared constraints + format +
split discipline). Then mcp-shell/SYNTHESIS.md (corrected app table) and mcp-shell/review/laneB-core-specs.report.md
(detailed signatures — but it predates the clean-break; UPDATE it: finance-free, pure MCP_SHELL_* env,
no FINANCE_ fallback, low-level filtered handlers, namespace field).

SCOPE: only `src/` — core wrapper, adapters, boot. NOT tests (Lane 2), NOT infra (Lanes 3/4).

Produce the definitive file plan for `src/`. Read the real reference code in
/Users/josepaz/Desktop/AI/finance-mcp-v3/src/ so LOC are defensible deltas, and the SDK shapes in
laneD-sdk-verification.report.md so runtime is correct.

Cover at minimum (split as the discipline dictates):
- `src/core/types.ts` (+ maybe `names.ts` if namespace derivation warrants) — the GovernedAdapter
  contract incl. `id`/`namespace`/`version`, capability types, ScopeRequirement, GovernedPrincipal,
  GovernedAdapterContext.
- `src/core/authorization.ts` — deny-by-default scope evaluation.
- `src/core/capabilityRegistry.ts` — validateAdapter + visibleCapabilities + namespace/scope-prefix checks.
- `src/core/runtime.ts` and its handlers — THIS IS THE PRIME SPLIT CANDIDATE. Lane B projects ~235 LOC
  with ~12 internal functions (4 list handlers, 4 invoke/read/get handlers, context builder, schema
  parse, audit-wrap). Decide and justify a split, e.g. `runtime.ts` (assembly) +
  `handlers/listHandlers.ts` + `handlers/toolHandler.ts` + `handlers/resourceHandler.ts` +
  `handlers/promptHandler.ts` + `requestContext.ts`. Give each resulting file its own row+LOC.
- `src/core/audit.ts`, `src/core/requestId.ts`, `src/core/toolResult.ts`, `src/core/manifest.ts`
  (adapter-derived scopes), `src/core/health.ts`.
- `src/core/auth/jwt.ts`, `discovery.ts`, `principal.ts` (re-authored finance-free).
- `src/core/config/env.ts`, `settings.ts` (MCP_SHELL_* only, no finance fallback).
- `src/core/index.ts` — public barrel exports for the package.
- `src/adapters/example/index.ts` (+ `store.ts` if a fake dependency proves lifecycle).
- `src/app.ts`, `src/server.ts`.

For each: path · purpose · key exports/contents · LOC est · imports · net-new|adapt-from-ref(cite).
Include the split-decisions section and the dependency-direction note (core never imports adapters).

OUTPUT: /Users/josepaz/Desktop/AI/mcp-shell/plan/app-src.plan.md
