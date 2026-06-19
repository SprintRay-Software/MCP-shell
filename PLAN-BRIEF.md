# mcp-shell — DEFINITIVE file-level planning pass (shared brief)

This is the authoritative planning pass. Output: a complete file-by-file plan with LOC estimates and
folder organization for the `mcp-shell` system. NO code is written this pass — only the plan.

READ FIRST (authoritative, in order):
1. `/Users/josepaz/Desktop/AI/mcp-shell/SYNTHESIS.md` — the locked decisions + corrected file tables.
2. `/Users/josepaz/Desktop/AI/mcp-shell/REVIEW-CONTEXT.md` — original plan + stack + source repos.
3. Your lane's named source reports in `review/` and the real code they cite.

## LOCKED DECISIONS (constraints — do NOT re-litigate; plan WITHIN these)

- **Fresh, finance-free standalone repo.** The strings `finance`/`sprintray` appear in NO source or
  module code. finance-mcp-v3 and finance-mcp-v2-infra are REFERENCES to read, never parents/`source=`.
- **Stack:** `@modelcontextprotocol/sdk@1.29.0`, `@hono/mcp@0.3.0`, `hono@4.12.25`, `@hono/node-server`,
  `zod`, TypeScript, vitest, distroless Node 22, arm64.
- **Wrapper contract:** `GovernedAdapter` data object with `id`/`namespace`/`version` + capability
  arrays (tools/resources/resourceTemplates/prompts) + handler functions; deny-by-default
  `ScopeRequirement {anyOf, allOf}`; missing scope = deny, never public.
- **Runtime (load-bearing, Lane D):** filtered `*/list` is NOT a first-class McpServer feature — use
  low-level `mcp.server.setRequestHandler(List*RequestSchema, …)` over the shell's own registry; gate
  at call/read/get time too; never toggle global `enabled` per request.
- **Kill static `tools_manifest.json`;** derive advertised scopes from adapter capabilities.
- **Namespace:** ship `id`/`namespace`/`version` + scope-prefix validation now; defer
  multi-adapter-on-one-server composition + `${ns}_${name}` derivation to Phase 2.
- **Example adapter** = the full-surface acceptance fixture (1 gated tool + 1 resource + 1 prompt) AND
  negative test fixtures (direct-call-denied, undeclared-scope-fails-startup, duplicate-name-fails).
- **Infra distribution = Model A:** versioned referenceable modules (git-ref + semver) + a turnkey
  `examples/full-stack` starter. Consumers are engineers who write a little TF.
- **Edge isolation = full stack per MCP** (own ALB/CF/WAF/cluster), but `service` and `edge` stay
  SEPARATE and wired by `target_group_arn` so a shared-edge composition is reachable later with no
  module rewrite.
- **Deploy = TF-owns-taskdef:** image deploy = bump digest-pinned image var → infra PR → apply.
- **Partial backend** (`backend "s3" {}` + `-backend-config`); a `bootstrap` module stands up the
  consumer's state bucket + lock + GitHub OIDC provider.
- **strictAcceptHeader:** default false.

## SPLIT DISCIPLINE (the user's explicit ask — "avoid huge files; split where it makes sense")

- Source files: **soft ceiling ~200 LOC, hard ~300.** If a file would exceed, propose a split — but
  ONLY when the split yields cohesive, separately-nameable units. Do NOT over-fragment into 15-line
  files; a split must "make sense" (one clear responsibility per file, minimal cross-imports).
- Terraform: a module's `main.tf` over ~150 LOC, or mixing unrelated resource families, is a split
  signal (e.g., separate `iam.tf`, `sg.tf`, or even separate modules). Explicitly DECIDE and JUSTIFY:
  one combined `edge` module (ALB+CF+WAF) vs three separate `alb`/`cloudfront`/`waf` modules — pick
  with rationale (finance kept them separate; composability + the shared-edge-later seam matter).
- For every file >150 LOC, state WHY it's not split (cohesion) or HOW you'd split it.

## OUTPUT FORMAT (strict — so the four lanes compose into one plan)

Write your report to the path your lane brief names, in `plan/`. Structure:

1. **Folder tree** for your scope (exact paths).
2. **Per-directory file table**, columns: `File | Purpose (1–2 lines) | Key contents/exports | LOC est | Kind (net-new | adapt-from-ref)`.
3. **Split decisions** section: every file >150 LOC — split or justified-whole, with reasoning.
4. **Imports/dependency notes** — what each file imports (esp. cross-module/edge↔service seams).
5. **Totals**: file count + summed LOC for your scope.
6. Mark CONFIRMED (verified vs real code/SDK/modules) vs ASSUMPTION. Cite file:line for "adapt-from-ref".

House rules: read-only on all repos; write ONLY your `plan/<name>.md`. Be concrete; LOC must be
defensible (compare to the real reference file when adapting). No prose padding.
