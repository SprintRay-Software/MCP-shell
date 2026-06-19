# Lane 2 - App Test + Tooling/Repo File Plan

Scope: app tests, build/tooling, app CI workflows, and repo meta only. No `src/` implementation files and no Terraform files are planned here.

Status basis:
- CONFIRMED: `SYNTHESIS.md` locks the clean standalone repo, low-level filtered MCP handlers, TF-owns-taskdef deploy flow, and Phase 1 acceptance gate (`mcp-shell/SYNTHESIS.md:10-23`, `mcp-shell/SYNTHESIS.md:77-94`, `mcp-shell/SYNTHESIS.md:147-151`).
- CONFIRMED: `finance-mcp-v3` is only a reference. It has useful scripts/config/Docker/test patterns, but the shell must use neutral `MCP_SHELL_*` names and must not inherit finance labels (`mcp-shell/SYNTHESIS.md:79-81`, `mcp-shell/SYNTHESIS.md:134-139`).
- CONFIRMED: `finance-mcp-v3` has no `.github/` workflow tree in this checkout, so app CI is net-new rather than adapted from that repo.

## Folder Tree

```text
mcp-shell/
  .github/
    workflows/
      ci.yml
      deploy-dev.yml
  test/
    support/
      authTransport.ts
      fixtures.ts
      stdout.ts
    acceptance/
      direct-call-denied.test.ts
      duplicate-name-fails.test.ts
      list-hides-without-scope.test.ts
      undeclared-scope-fails-startup.test.ts
    adapters/
      example.test.ts
    core/
      auth/
        discovery.test.ts
        jwt.test.ts
        principal.test.ts
      config/
        env.test.ts
        settings.test.ts
      audit.test.ts
      authorization.test.ts
      capabilityRegistry.test.ts
      health.test.ts
      manifest.test.ts
      requestId.test.ts
      runtime.prompts.test.ts
      runtime.resources.test.ts
      runtime.tools.test.ts
      toolResult.test.ts
      types.test.ts
    app.test.ts
  .dockerignore
  .env.example
  .gitignore
  .npmrc
  AGENTS.md
  Dockerfile
  README.md
  eslint.config.js
  package-lock.json
  package.json
  prettier.config.js
  tsconfig.json
  vitest.config.ts
```

`LICENSE` is intentionally omitted for Phase 1. The package stays private/`UNLICENSED`; add a license file only after the repo is shared outside the private/internal boundary.

## `test/support/`

| File | Purpose | Key contents/assertion support | LOC est | Kind |
|---|---|---|---:|---|
| `test/support/authTransport.ts` | SDK client/server test harness that injects auth metadata. | Wrap linked in-memory transports but forwards server-bound messages with `MessageExtraInfo.authInfo`; helpers like `connectClient(runtime, { scopes, subject, clientId })`; closes client/server safely. Required because plain `InMemoryTransport` does not populate `extra.authInfo` (`mcp-shell/review/laneB-core-specs.report.md:645-656`; current v3 runtime test uses plain `InMemoryTransport`, `finance-mcp-v3/test/mcp/runtime.test.ts:11-16`). | 115 | net-new |
| `test/support/fixtures.ts` | Shared fixture builders for small tests without repeating adapter literals. | `settingsFixture()`, `authInfoFixture()`, scoped principals, full-surface governed adapter with tool/resource/template/prompt, duplicate-name adapter, undeclared-scope adapter, OIDC metadata fixture. Keeps each test file below mega-test size. | 130 | net-new |
| `test/support/stdout.ts` | Capture structured audit stdout without leaking process-global state between tests. | `captureStdout(fn)`, JSON-line parser, restore in `finally`; used by audit/runtime/acceptance tests. | 45 | net-new |

## `test/core/`

| File | Purpose | Key assertions | LOC est | Kind |
|---|---|---|---:|---|
| `test/core/types.test.ts` | Compile-time fixture for the public adapter contract. | Typed `GovernedAdapter` includes `id`/`namespace`/`version`, zod tool schema, resource, resource template, prompt, and handler context; no runtime behavior. Based on Lane B type contract (`mcp-shell/review/laneB-core-specs.report.md:22-167`). | 40 | net-new |
| `test/core/authorization.test.ts` | Unit coverage for deny-by-default scope evaluation. | Denies `{}` and empty arrays; `allOf` requires all scopes; `anyOf` accepts one scope; both clauses must pass when present; denial text includes missing scopes but no token text (`mcp-shell/review/laneB-core-specs.report.md:209-216`). | 80 | net-new |
| `test/core/capabilityRegistry.test.ts` | Startup validation and visibility read-model tests. | Valid adapter builds maps and sorted scope union; duplicate tool/prompt/resource URI/public name throws deterministic error; empty or undeclared scope throws; invalid template syntax throws; missing handler/read/get throws; null or under-scoped principal sees no capabilities; scoped principal sees only allowed capabilities (`mcp-shell/review/laneB-core-specs.report.md:281-296`; `mcp-shell/review/laneA-architecture.report.md:124-133`). | 145 | net-new |
| `test/core/audit.test.ts` | Structured audit event and redaction tests. | `auditRecord()` maps subject/clientId; sorts required scopes; redacts nested `authorization`, `cookie`, `token`, `secret`, `password`, `api_key`, `apikey`; handles cyclic/deep objects; `auditEvent()` writes one JSON line and never throws (`mcp-shell/review/laneB-core-specs.report.md:353-364`). | 100 | net-new |
| `test/core/toolResult.test.ts` | MCP tool result normalization tests. | Plain object becomes one JSON text content item; existing `CallToolResult` passes through; `errorResult()` sets `isError`; circular input does not throw. Adapts finance's JSON text result pattern (`finance-mcp-v3/src/mcp/toolResult.ts:1-11`) with Lane B's safer API (`mcp-shell/review/laneB-core-specs.report.md:392-433`). | 50 | adapt-from-ref (`finance-mcp-v3/src/mcp/toolResult.ts:1-11`) |
| `test/core/manifest.test.ts` | Adapter-derived scope manifest tests. | Unique sorted scopes from tools/resources/templates/prompts; includes both `anyOf` and `allOf`; no filesystem JSON dependency. Replaces v3's static JSON manifest drift risk (`finance-mcp-v3/src/config/toolsManifest.ts:1-20`, `finance-mcp-v3/config/tools_manifest.json:3-15`). | 55 | net-new |
| `test/core/requestId.test.ts` | Fallback audit/request id tests. | `newRequestId()` returns non-empty UUID-shaped string and successive calls differ (`mcp-shell/review/laneB-core-specs.report.md:366-390`). | 20 | net-new |
| `test/core/health.test.ts` | Health/readiness route tests. | `healthInfo(settings)` reports configured service/version/environment; `/health` is 200 and does not call readiness; `/ready` is 200 when no hook or hook resolves; `/ready` is 503 with bounded reason when readiness rejects. Adapts v3's route shape but replaces static ready (`finance-mcp-v3/src/health.ts:25-30`, `finance-mcp-v3/test/health.test.ts:5-22`). | 70 | adapt-from-ref (`finance-mcp-v3/src/health.ts:25-30`; `finance-mcp-v3/test/health.test.ts:5-22`) |
| `test/core/runtime.tools.test.ts` | Tool list/call enforcement through the SDK client harness. | No auth hides scoped tools; `example:tool:read` lists only the tool; authorized call succeeds and receives governed context subject/requestId; direct call without scope returns `isError`; invalid args return `isError` and do not invoke handler; allow/deny audit lines emitted. Splits Lane B's combined runtime assertions by capability kind (`mcp-shell/review/laneB-core-specs.report.md:623-651`). | 135 | net-new |
| `test/core/runtime.resources.test.ts` | Resource and template list/read enforcement through the SDK client harness. | No auth hides resources/templates; scoped principal sees fixed resource and matching template; authorized read returns expected URI/content; unauthorized fixed or template read throws not-found/invalid params and audits deny; template with no `list()` appears only in `resources/templates/list`. Covers Lane D's template-list/read caveat (`mcp-shell/review/laneB-core-specs.report.md:623-643`). | 145 | net-new |
| `test/core/runtime.prompts.test.ts` | Prompt list/get enforcement through the SDK client harness. | No auth hides prompts; scoped principal sees prompt; authorized get validates args and returns one user text message; unauthorized get throws not-found/invalid params and audits deny; bad args fail before handler. | 125 | net-new |

## `test/core/auth/` and `test/core/config/`

| File | Purpose | Key assertions | LOC est | Kind |
|---|---|---|---:|---|
| `test/core/auth/principal.test.ts` | Principal construction from SDK `AuthInfo`. | `extra.claims.sub` wins for subject; falls back to `clientId`; scopes become a read-only set; null/undefined returns null. Adapts v3 principal logic while renaming `permissions` to `scopes` (`finance-mcp-v3/src/auth/principal.ts:9-23`; `mcp-shell/review/laneB-core-specs.report.md:660-697`). | 45 | adapt-from-ref (`finance-mcp-v3/src/auth/principal.ts:9-23`) |
| `test/core/auth/jwt.test.ts` | Auth0 RS256 verifier and Hono bearer middleware tests. | Generated local JWK signs token; merges and dedupes `permissions` + `scope`; maps client id and expiry; rejects wrong issuer/audience/expired/malformed without echoing token; missing/invalid bearer returns exact MCP challenge. Adapts current v3 test but switches to neutral scopes and `principal.scopes` (`finance-mcp-v3/test/auth/jwt.test.ts:42-101`; `finance-mcp-v3/src/auth/jwt.ts:27-72`, `finance-mcp-v3/src/auth/jwt.ts:91-100`). | 135 | adapt-from-ref (`finance-mcp-v3/test/auth/jwt.test.ts:42-101`) |
| `test/core/auth/discovery.test.ts` | OAuth authorization-server and protected-resource metadata tests. | Path-specific protected-resource URL and bearer challenge; protected metadata uses injected `scopesSupported`; Auth0 metadata uses injected OIDC fetch and expected grant/PKCE fields; bare protected-resource alias redirects to MCP-specific metadata. Adapts current discovery tests but removes file-backed `launchedScopes()` (`finance-mcp-v3/test/auth/discovery.test.ts:28-99`; `finance-mcp-v3/src/auth/discovery.ts:30-77`). | 125 | adapt-from-ref (`finance-mcp-v3/test/auth/discovery.test.ts:28-99`) |
| `test/core/config/env.test.ts` | Primitive env parser tests. | Blank optional strings return defaults; required blank throws; bool accepts `1,true,yes,on`; invalid int throws. Adapts generic v3 helpers (`finance-mcp-v3/src/config/env.ts:1-41`). | 45 | adapt-from-ref (`finance-mcp-v3/src/config/env.ts:1-41`) |
| `test/core/config/settings.test.ts` | Shell env contract tests. | Uses only `MCP_SHELL_*`; no `FINANCE_*` fallback; normalizes base URL, issuer, and path; `MCP_SHELL_PORT` beats `PORT`; default service/resource names are neutral; JWKS/OIDC defaults derive from issuer. Adapts normalization behavior from v3, not its env names (`finance-mcp-v3/src/config/settings.ts:22-69`; `mcp-shell/SYNTHESIS.md:134-139`). | 85 | adapt-from-ref (`finance-mcp-v3/src/config/settings.ts:22-69`) |

## `test/adapters/`, `test/acceptance/`, and `test/app.test.ts`

| File | Purpose | Key assertions | LOC est | Kind |
|---|---|---|---:|---|
| `test/adapters/example.test.ts` | Example adapter as the full-surface seam fixture. | `validateAdapter(exampleAdapter)` passes; scope union equals expected tool/resource/prompt scopes; each capability has non-empty required scopes; optional store readiness can be toggled if Lane 1 includes `src/adapters/example/store.ts`. | 75 | net-new |
| `test/acceptance/direct-call-denied.test.ts` | Named negative fixture for direct-call bypass. | Known tool/resource/prompt names are not enough: without scope, direct `tools/call`, `resources/read`, and `prompts/get` are denied even if the client bypasses list; handlers are not invoked; audit emits deny. Required by acceptance gate (`mcp-shell/SYNTHESIS.md:147-151`; `mcp-shell/review/laneA-architecture.report.md:67-71`). | 70 | net-new |
| `test/acceptance/undeclared-scope-fails-startup.test.ts` | Named negative fixture for undeclared required scopes. | `createCapabilityRegistry()`/`createApp()` throws before serving when a capability requires a scope outside adapter-owned declarations/prefix; error is deterministic and contains no token/secret. Required by Lane A (`mcp-shell/review/laneA-architecture.report.md:75-83`, `mcp-shell/review/laneA-architecture.report.md:131-133`). | 55 | net-new |
| `test/acceptance/duplicate-name-fails.test.ts` | Named negative fixture for duplicate capability names. | Duplicate local/public tool names, duplicate prompt names, and duplicate resource URIs fail startup; no route/runtime is created. Required by Lane A collision risk (`mcp-shell/review/laneA-architecture.report.md:31-42`, `mcp-shell/review/laneA-architecture.report.md:132-133`). | 55 | net-new |
| `test/acceptance/list-hides-without-scope.test.ts` | Named acceptance fixture proving list filtering is data minimization. | `tools/list`, `resources/list`, `resources/templates/list`, and `prompts/list` hide all scoped capabilities without auth; partial scopes show only matching capability kind; direct operation tests remain the security boundary. Required by SYNTHESIS and Lane D filtered-list correction (`mcp-shell/SYNTHESIS.md:10-16`, `mcp-shell/SYNTHESIS.md:147-151`). | 85 | net-new |
| `test/app.test.ts` | Hono app composition and route wiring tests. | Injecting fixture adapter changes discovery scopes; `/health` and `/ready` stay public; `/mcp` returns 401 challenge when `requireAuth=true`; `requireAuth=false` still leaves scoped capabilities hidden without `authInfo`; runtime connects once across multiple MCP requests. Adapts v3's side-effect-free factory and route mounting shape (`finance-mcp-v3/src/app.ts:8-31`). | 90 | adapt-from-ref (`finance-mcp-v3/src/app.ts:8-31`) |

## Build/Tooling

| File | Purpose | Key contents | LOC est | Kind |
|---|---|---|---:|---|
| `package.json` | Private Node 22 TypeScript package manifest. | `"private": true`, `"type": "module"`, `"license": "UNLICENSED"`; scripts: `dev`, `start`, `build`, `typecheck`, `test`, `test:watch`, `lint`, `format`, `format:check`; exact resolved deps: `@hono/mcp@0.3.0`, `@hono/node-server@2.0.5`, `@modelcontextprotocol/sdk@1.29.0`, `hono@4.12.25`, `jose@6.2.3`, `zod@4.4.3`; dev deps exact from lock: `@eslint/js@9.39.4`, `@types/node@22.19.21`, `eslint@9.39.4`, `prettier@3.8.4`, `tsx@4.22.4`, `typescript@5.9.3`, `typescript-eslint@8.61.1`, `vitest@2.1.9`. Drops finance-only `pg` and `pgsql-parser` from the reference (`finance-mcp-v3/package.json:9-40`; lock evidence at `finance-mcp-v3/package-lock.json:646-663`, `finance-mcp-v3/package-lock.json:746-749`, `finance-mcp-v3/package-lock.json:2699-2707`, `finance-mcp-v3/package-lock.json:2857-2860`, `finance-mcp-v3/package-lock.json:4742-4745`). | 65 | adapt-from-ref (`finance-mcp-v3/package.json:9-40`) |
| `package-lock.json` | Committed npm lockfile for reproducible CI and Docker builds. | Generated from `package.json` with exact pins; no hand edits; expected to shrink relative to v3 by removing DB/parser deps but still large because SDK brings transitive HTTP/OAuth packages. | 4200 | net-new (generated; version basis from `finance-mcp-v3/package-lock.json`) |
| `tsconfig.json` | Strict NodeNext TypeScript config. | `target/lib ES2023`, `module/moduleResolution NodeNext`, `strict`, `noUncheckedIndexedAccess`, `rootDir "."`, `outDir "dist"`, includes `src/**/*.ts` and `test/**/*.ts` only. Adapts v3 config (`finance-mcp-v3/tsconfig.json:1-17`). | 20 | adapt-from-ref (`finance-mcp-v3/tsconfig.json:1-17`) |
| `vitest.config.ts` | Test runner config. | `include: ['test/**/*.test.ts']`, Node environment default, no coverage gate in Phase 1. Adapts v3 config (`finance-mcp-v3/vitest.config.ts:1-7`). | 12 | adapt-from-ref (`finance-mcp-v3/vitest.config.ts:1-7`) |
| `eslint.config.js` | Flat ESLint config for TS. | Ignores `dist`, `node_modules`, `coverage`; uses `@eslint/js` recommended and `typescript-eslint` recommended; no stylistic churn rules. Adapts v3 config (`finance-mcp-v3/eslint.config.js:1-8`). | 16 | adapt-from-ref (`finance-mcp-v3/eslint.config.js:1-8`) |
| `prettier.config.js` | Formatting policy. | Single source for Prettier defaults: semicolons false, single quotes true, trailing commas all, print width 100. Net-new because v3 has scripts but no config (`finance-mcp-v3/package.json:16-17`). | 5 | net-new |
| `Dockerfile` | Production image build. | Multi-stage Node 22 deps/build/runtime; `npm ci`, `npm run build`, `npm prune --omit=dev`; distroless `gcr.io/distroless/nodejs22-debian12:nonroot`; finance-free env defaults `MCP_SHELL_BIND_HOST=0.0.0.0`, `MCP_SHELL_PORT=8000`; copy `package.json`, `node_modules`, `dist`; no `config` copy. Adapts v3 distroless pattern while replacing finance env (`finance-mcp-v3/Dockerfile:1-26`). | 32 | adapt-from-ref (`finance-mcp-v3/Dockerfile:1-26`) |
| `.dockerignore` | Keep build context small and secret-free. | Ignore `node_modules`, `dist`, `.git`, `.env*`, logs, `coverage`, `test`, `.codex-runs`; allow `.env.example` only if Docker context needs docs. Adapts v3 ignore list (`finance-mcp-v3/.dockerignore:1-9`). | 12 | adapt-from-ref (`finance-mcp-v3/.dockerignore:1-9`) |
| `.gitignore` | Local generated/noise exclusions. | Ignore `node_modules/`, `dist/`, `.env`, `.env.*`, keep `!.env.example`, logs, `.DS_Store`, `coverage/`, `.codex-runs/`; add `.turbo/` only if future tooling introduces it. Adapts v3 (`finance-mcp-v3/.gitignore:1-9`). | 14 | adapt-from-ref (`finance-mcp-v3/.gitignore:1-9`) |
| `.npmrc` | Guard future installs toward exact locked deps. | `save-exact=true`, `package-lock=true`, `fund=false`, `audit=false` for deterministic local edits; CI can run explicit audit separately if desired. | 5 | net-new |

## App CI

| File | Purpose | Key contents | LOC est | Kind |
|---|---|---|---:|---|
| `.github/workflows/ci.yml` | Pull request app quality gate. | Triggers on PR and main pushes; Node 22; `npm ci`; `npm run format:check`; `npm run lint`; `npm run typecheck`; `npm test`; `npm run build`; uploads no secrets/artifacts by default. Uses scripts modeled on the v3 README development order (`finance-mcp-v3/README.md:11-18`). | 70 | net-new |
| `.github/workflows/deploy-dev.yml` | Dev image publish plus Terraform-owned taskdef handoff and probes. | Trigger on main push and manual dispatch; OIDC permissions for AWS/ECR only; buildx `linux/arm64`; tag by commit SHA; push to ECR; resolve immutable image digest; create/update an infra handoff PR that changes the digest-pinned image variable under the Lane 3/4 infra root; never calls `aws ecs update-service` and never applies Terraform; probe job runs after manual/repository-dispatch apply signal against `/health`, `/ready`, `/.well-known/oauth-protected-resource/mcp`, and unauthenticated `/mcp` 401 `WWW-Authenticate` challenge. Follows locked TF-owns-taskdef decision (`mcp-shell/SYNTHESIS.md:83-90`). | 145 | net-new |

## Repo Meta

| File | Purpose | Key contents | LOC est | Kind |
|---|---|---|---:|---|
| `README.md` | Primary operator/developer doc. | What the shell is; quickstart (`npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run dev`); adapter contract summary; how to add an adapter; auth/scopes model; local MCP testing note about auth metadata; Docker run; deploy handoff; "stand up your own" pointer to `infra/examples/full-stack/README.md` without embedding Terraform details here. Adapts v3 command block but rewrites content finance-free (`finance-mcp-v3/README.md:9-18`). | 220 | adapt-from-ref (`finance-mcp-v3/README.md:9-18`) |
| `AGENTS.md` | Repo-local rules for future agents. | Finance-free invariant; read `SYNTHESIS.md` before architecture changes; core never imports adapters; tests must preserve the four named acceptance fixtures; app CI must not apply Terraform; no secrets in `.env.example`, chat, logs, or commits; ask before external blast-radius actions. | 95 | net-new |
| `.env.example` | Non-secret local env contract. | `MCP_SHELL_SERVICE_NAME`, `MCP_SHELL_RESOURCE_NAME`, `MCP_SHELL_ENVIRONMENT`, `MCP_SHELL_VERSION`, `MCP_SHELL_PUBLIC_BASE_URL`, `MCP_SHELL_MCP_PATH`, `MCP_SHELL_AUTH_ISSUER`, `MCP_SHELL_AUTH_AUDIENCE`, `MCP_SHELL_JWKS_URL`, `MCP_SHELL_AUTH0_OPENID_CONFIGURATION_URL`, `MCP_SHELL_REQUIRE_AUTH`, `MCP_SHELL_BIND_HOST`, `MCP_SHELL_PORT`, `LOG_LEVEL`; no DB URL, no secrets, no `FINANCE_*`. Adapts v3 env-file shape but removes finance-only settings (`finance-mcp-v3/.env.example:1-26`). | 35 | adapt-from-ref (`finance-mcp-v3/.env.example:1-26`) |

## Split Decisions

- `package-lock.json` (~4,200 LOC): keep as one generated file. Do not split or hand-edit; npm owns it.
- `README.md` (~220 LOC): keep whole for Phase 1 because it is the single repo entrypoint. Split into `docs/adapter.md` and `docs/deploy.md` only once those sections become detailed procedures.
- `test/core/capabilityRegistry.test.ts` (~145 LOC): keep just under the ceiling because validation and visibility share fixture setup. If it crosses 150 LOC during implementation, split into `capabilityRegistry.validation.test.ts` and `capabilityRegistry.visibility.test.ts`.
- `test/core/runtime.resources.test.ts` (~145 LOC): keep together because fixed resources and resource templates share MCP resource request setup. If it grows, split `runtime.resourceTemplates.test.ts`.
- `.github/workflows/deploy-dev.yml` (~145 LOC): keep as one workflow because build/push, handoff PR, and probes are one dev deploy lifecycle. If implementation crosses 150 LOC, move shell probe logic into `scripts/probe-dev.mjs` rather than splitting workflow triggers.
- No 400 LOC runtime mega-test: runtime assertions are split by capability kind plus four named acceptance fixtures.

## Imports/Dependency Notes

- Test files import production code through ESM paths under `src/`; production code must not import `test/`.
- `test/support/authTransport.ts` imports SDK client/transport types and `AuthInfo`, but does not verify JWTs or create bearer tokens; JWT behavior stays in `test/core/auth/jwt.test.ts`.
- Runtime tests use SDK client requests where possible; app tests use Hono `app.request()` for HTTP routing, challenge headers, and discovery.
- `package.json` intentionally excludes `pg`, `@types/pg`, and `pgsql-parser`; those are finance adapter concerns in v3 (`finance-mcp-v3/package.json:24-27`, `finance-mcp-v3/package-lock.json:1185-1194`, `finance-mcp-v3/package-lock.json:3357-3365`).
- App CI depends on repository variables/secrets supplied by the infra/bootstrap lane (`AWS_REGION`, `AWS_ROLE_ARN`, `ECR_REPOSITORY`, dev URL, and an infra handoff token if branch protection requires it). It must not contain hardcoded account IDs or secret values.
- `deploy-dev.yml` may edit Terraform variable files as a PR handoff, but it does not own or plan those Terraform files in this lane.

## Totals

| Scope | Files | LOC est |
|---|---:|---:|
| Tests and test support | 25 | 2,120 |
| Build/tooling excluding generated lockfile | 9 | 181 |
| App CI workflows | 2 | 215 |
| Repo meta | 3 | 350 |
| Generated `package-lock.json` | 1 | 4,200 |
| Total excluding generated lockfile | 39 | 2,866 |
| Total including generated lockfile | 40 | 7,066 |
