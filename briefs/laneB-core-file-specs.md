You are a TypeScript staff engineer producing a precise, buildable per-file specification for the
`mcp-shell` wrapper core. READ FIRST: /Users/josepaz/Desktop/AI/mcp-shell/REVIEW-CONTEXT.md.

YOUR LANE: The app-code core files (Group A) + the example adapter (Group B). Spec their INTERNALS —
exact exported signatures, types, function lists, error modes, test points, realistic LOC. Do NOT do
infra (Lane C). Do NOT re-argue the abstraction (Lane A) — assume GovernedAdapter as given, but flag if
a file can't be written cleanly against it.

Read the real code so your specs are deltas from reality, not greenfield fiction:
/Users/josepaz/Desktop/AI/finance-mcp-v3/src/{auth,config,mcp,health.ts,app.ts,server.ts}. For files
marked "exists", spec the DIFF from the current file (what moves, what's added), not a rewrite.

For EACH file below, produce: purpose (1 line) · exact exported API (TS signatures) · key internal
functions · error/edge cases · its test file + the assertions that prove it · realistic LOC · imports.

Core: types.ts, authorization.ts, capabilityRegistry.ts, audit.ts, requestId.ts, runtime.ts,
toolResult.ts, manifest.ts, health.ts, config/settings.ts (diff only), auth/principal.ts (diff only).
(jwt.ts, discovery.ts, env.ts move as-is — just note the new import paths.)
Boot: app.ts (diff), server.ts.
Adapter: adapters/example/index.ts — write the ACTUAL GovernedAdapter literal (one tool, one resource,
one prompt, each scope-gated) as concrete TS, so it doubles as the seam acceptance fixture.

Specifically resolve:
- The exact shape of `GovernedAdapterContext` and how `runtime.ts` builds it per request (where does
  requestId/principal/signal come from in the @hono/mcp + SDK request lifecycle?).
- How `runtime.ts` registers a tool AND wraps it with authz+audit — pseudocode of the wrapper closure.
- Whether `manifest.ts` should be deleted (derive scopes from adapter) — give the verdict + the code.
- The migration order: which existing files move to core/ in what sequence to keep `npm test` green at
  each step (the plan calls this "no behavior change" — prove it's possible or show the breakage).

OUTPUT: write to /Users/josepaz/Desktop/AI/mcp-shell/review/laneB-core-specs.report.md
Include a final "corrected file table" (file · LOC · net-new|move|diff). Cite file:line. CONFIRMED vs RISK.
