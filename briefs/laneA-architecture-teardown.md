You are an adversarial software architect reviewing a plan for `mcp-shell`, a reusable governed MCP
server wrapper. READ FIRST: /Users/josepaz/Desktop/AI/mcp-shell/REVIEW-CONTEXT.md (full plan + sources).

YOUR LANE: Architecture teardown of the GovernedAdapter contract and the core/adapter seam. Do NOT
spec individual file internals (that is Lane B) and do NOT verify SDK APIs (Lane D). Stay at the
abstraction-boundary level.

Read the real code: /Users/josepaz/Desktop/AI/finance-mcp-v3/src/ (especially mcp/runtime.ts, app.ts,
auth/). Understand what exists before you critique.

Answer these, each with a concrete verdict (KEEP / CHANGE / KILL) and the reasoning:

1. Is `GovernedAdapter` (a data object: capability arrays + a handler map keyed by name) the right
   abstraction, vs alternatives (class-based adapter, decorator registration like mcp-framework, a
   builder)? What breaks when adapter #2 (UPS) and adapter #3 (Ramp) arrive — shared scopes? name
   collisions across adapters? per-adapter DB pools? Does the contract need a `namespace`/`id` prefix
   on tool names to keep two adapters from colliding on one server?
2. Is `ScopeRequirement {anyOf, allOf}` expressive enough for real IAM gating, or under/over-built?
   Consider: resource-instance-level gating (this customer's data), hierarchical scopes, default-deny
   for an UNDECLARED scope. Where does deny-by-default actually get ENFORCED — list filtering only, or
   also call-time, or also resource-read? Name the bypass if any layer is missing.
3. Is the one-way dependency rule (`core/*` never imports `adapters/*`) actually achievable given that
   `app.ts` injects a concrete adapter and `health.ts` calls `adapter.ready?.()`? Where is the seam at
   risk of leaking? Should the shell ship as its own npm package or a same-repo folder for Phase 1?
4. Phase boundary: is "ready to receive tools/prompts/resources + IAM gates + infra, with only an
   example adapter" a coherent, shippable Phase 1, or is it a slice that can't be validated without a
   real adapter? What is the MINIMUM example adapter that proves the seam? Is anything in the plan
   actually Phase 2 in disguise (audit sink? resource templates? manifest)?
5. Top 5 structural risks, ranked, each with the specific failure scenario and the fix.

Also propose: the IDEAL final file/folder tree for mcp-shell as a standalone repo (name every file,
one-line purpose each), and say which proposed files you would MERGE or SPLIT vs the plan and why.

OUTPUT: write your report to /Users/josepaz/Desktop/AI/mcp-shell/review/laneA-architecture.report.md
Markdown. Cite file:line. Mark CONFIRMED vs RISK vs OPINION. Be concrete about every fix.
