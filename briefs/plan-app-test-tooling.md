LANE 2 — App TEST + TOOLING/REPO plan. READ FIRST: mcp-shell/PLAN-BRIEF.md, then SYNTHESIS.md and
review/laneB-core-specs.report.md (test assertions per file) + review/laneA-architecture.report.md
(the negative fixtures the acceptance gate requires).

SCOPE: everything in the repo that is NOT `src/` and NOT Terraform. I.e. the `test/` tree, the build/
tooling files, the app CI workflows, and repo meta files. NOT infra modules/env (Lanes 3/4).

Produce the definitive file plan for:
- `test/` — mirror of src with: core unit tests (authorization, capabilityRegistry, audit, toolResult,
  manifest, requestId, health, runtime), auth tests (jwt, discovery, principal), `app.test.ts`,
  `adapters/example.test.ts`, and the negative/acceptance fixtures (direct-call-denied,
  undeclared-scope-fails-startup, duplicate-name-fails, list-hides-without-scope). Include the test
  support helper `test/support/authTransport.ts` (injects MessageExtraInfo.authInfo — Lane B/D note
  that plain InMemoryTransport carries no AuthInfo). One row per test file with purpose + key
  assertions + LOC. Apply split discipline (a 400-LOC mega-test should split by capability kind).
- Build/tooling: `package.json` (scripts: dev, build, test, lint, format, typecheck; deps pinned to
  the locked versions), `tsconfig.json`, `vitest.config.ts`, `eslint.config.js`, `prettier.config.js`,
  `Dockerfile` (distroless multi-stage — adapt from finance-mcp-v3/Dockerfile, finance-free),
  `.dockerignore`, `.gitignore`, `.npmrc` if needed.
- App CI: `.github/workflows/ci.yml` (Node 22, fmt/lint/typecheck/test/build on PR) and
  `.github/workflows/deploy-dev.yml` (build+push arm64 to ECR, then TF-owns-taskdef handoff: bump
  digest-pinned image var → infra PR; plus post-deploy probes /health,/ready,PRM,401-challenge).
- Repo meta: `README.md` (what the shell is + how to add an adapter + "stand up your own" pointer),
  `AGENTS.md` (repo-local agent rules), `LICENSE` if relevant, `.env.example`.

For each: path · purpose · key contents · LOC est · net-new|adapt-from-ref(cite finance-mcp-v3 file).

OUTPUT: /Users/josepaz/Desktop/AI/mcp-shell/plan/app-test-tooling.plan.md
