You are an MCP protocol + SDK correctness auditor. The plan for `mcp-shell` makes assumptions about what
@modelcontextprotocol/sdk and @hono/mcp actually support. Your job: VERIFY each against the real
installed code and the MCP spec. READ FIRST: /Users/josepaz/Desktop/AI/mcp-shell/REVIEW-CONTEXT.md.

YOUR LANE: SDK/protocol reality only. Do NOT design files (Lanes A/B) or infra (Lane C). This lane
exists because plausible-but-wrong API assumptions are the highest-risk failure.

Read the actual installed packages (cite .d.ts file:line):
- /Users/josepaz/Desktop/AI/finance-mcp-v3/node_modules/@modelcontextprotocol/sdk/
- /Users/josepaz/Desktop/AI/finance-mcp-v3/node_modules/@hono/mcp/
- Cross-check current usage in finance-mcp-v3/src/mcp/runtime.ts and src/auth/jwt.ts (it already uses
  bearerAuth, McpServer.registerTool, StreamableHTTPTransport, AuthInfo) — so some of this is proven.

VERIFY each assumption — answer CONFIRMED (with signature) / FALSE / PARTIAL:
1. `McpServer.registerTool(name, {description, inputSchema}, handler)` — exact signature, and does the
   handler receive an `extra` arg carrying AuthInfo? How does a tool handler read the caller's scopes at
   call time? (This is how call-time deny-by-default must work.)
2. `registerResource` / `registerPrompt` — do they exist on McpServer and what are their signatures?
   Can we register resource TEMPLATES (uriTemplate)? Cite.
3. **FILTERED list handlers** — the plan needs `tools/list`, `resources/list`, `prompts/list` to return
   only capabilities the caller's scopes satisfy. Does the SDK let us override/intercept the list
   handlers, or are tool lists static once registered? Is there a per-request list hook, or must we
   register/unregister dynamically, or set a `enabled`/visibility callback? Find the REAL mechanism
   (e.g. `server.server.setRequestHandler(...)`, capability `listChanged`, or McpServer-level filtering)
   and cite it. If filtered listing is NOT cleanly supported, say so loudly — it's load-bearing.
4. **Resource read enforcement** — when a caller reads a resource URI, where do we intercept to gate by
   scope? Signature of the read handler + how it sees AuthInfo.
5. Does `@hono/mcp` `StreamableHTTPTransport` propagate AuthInfo from the Hono context (set by
   bearerAuth) into the MCP request `extra`? Trace the path from `c.set('auth', authInfo)` to the tool
   handler's `extra.authInfo`. If the bridge doesn't exist, that's a critical finding.
6. Is `requestId`/`signal` available to handlers via `extra`? (RequestHandlerExtra shape — cite.)
7. SDK + @hono/mcp + hono versions installed (from package.json / node_modules). Note any version where
   these APIs differ from latest docs.

OUTPUT: write to /Users/josepaz/Desktop/AI/mcp-shell/review/laneD-sdk-verification.report.md
For each of the 7: verdict + exact signature + .d.ts file:line. End with a "load-bearing risks" list:
any plan assumption that is FALSE/PARTIAL and what the wrapper must do instead.
