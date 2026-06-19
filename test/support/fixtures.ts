import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import type { OidcMetadata } from '../../src/core/auth/discovery.js'
import { loadSettings, type Settings } from '../../src/core/config/settings.js'
import type { GovernedAdapter, GovernedPrincipal } from '../../src/core/types.js'

export const TOOL_SCOPE = 'fixture:tool:read'
export const RESOURCE_SCOPE = 'fixture:resource:read'
export const PROMPT_SCOPE = 'fixture:prompt:read'
export const FIXTURE_SCOPES = [TOOL_SCOPE, RESOURCE_SCOPE, PROMPT_SCOPE] as const

export type InvocationLog = Record<'tools' | 'resources' | 'prompts', string[]> & {
  ready: number
}

export function settingsFixture(overrides: Partial<Settings> = {}): Settings {
  return {
    ...loadSettings({
      MCP_SHELL_AUTH_ISSUER: 'https://issuer.fixture.example/',
      MCP_SHELL_AUTH_AUDIENCE: 'https://fixture.example/mcp',
      MCP_SHELL_REQUIRE_AUTH: 'true',
    }),
    ...overrides,
  }
}

export const authInfoFixture = (scopes: readonly string[] = FIXTURE_SCOPES): AuthInfo => ({
  token: 'fixture-token',
  clientId: 'fixture-client',
  scopes: [...scopes],
  extra: { claims: { sub: 'fixture-subject' } },
})

export const principalFixture = (
  scopes: readonly string[] = FIXTURE_SCOPES,
): GovernedPrincipal => ({
  subject: 'fixture-subject',
  clientId: 'fixture-client',
  scopes: new Set(scopes),
})

export function requestExtraFixture(scopes: readonly string[] = []) {
  return {
    signal: new AbortController().signal,
    requestId: 'rpc-1',
    authInfo: scopes.length > 0 ? authInfoFixture(scopes) : undefined,
    requestInfo: { headers: { 'x-request-id': 'req-1' } },
    sendNotification: async () => {},
    sendRequest: async () => Promise.reject(new Error('unexpected sendRequest')),
  }
}

export function invocationLogFixture(): InvocationLog {
  return { tools: [], resources: [], prompts: [], ready: 0 }
}

function textResource(uri: URL, text: string) {
  return { contents: [{ uri: uri.href, text }] }
}

function logged<T>(target: string[], requestId: string, result: T): T {
  target.push(requestId)
  return result
}

const summaryPromptResult = {
  messages: [
    { role: 'user' as const, content: { type: 'text' as const, text: 'Summarize status' } },
  ],
}

export function fullSurfaceAdapter(log: InvocationLog = invocationLogFixture()): GovernedAdapter {
  return {
    id: 'fixture',
    namespace: 'fixture',
    version: '1.0.0',
    declaredScopes: FIXTURE_SCOPES,
    ready: () => {
      log.ready += 1
    },
    tools: [
      {
        name: 'fixture_ping',
        requiredScopes: { allOf: [TOOL_SCOPE] },
        handler: (_args, ctx) => logged(log.tools, ctx.requestId, { message: 'pong' }),
      },
    ],
    resources: [
      {
        name: 'fixture_status',
        uri: 'fixture://status',
        requiredScopes: { allOf: [RESOURCE_SCOPE] },
        read: (uri, ctx) => logged(log.resources, ctx.requestId, textResource(uri, 'status')),
      },
    ],
    resourceTemplates: [
      {
        name: 'fixture_item',
        uriTemplate: 'fixture://items/{id}',
        requiredScopes: { allOf: [RESOURCE_SCOPE] },
        list: () => ({
          resources: [{ name: 'fixture_item_demo', uri: 'fixture://items/demo' }],
        }),
        read: (uri, variables) => textResource(uri, `item:${String(variables.id)}`),
      },
    ],
    prompts: [
      {
        name: 'fixture_summary',
        requiredScopes: { allOf: [PROMPT_SCOPE] },
        get: (_args, ctx) => logged(log.prompts, ctx.requestId, summaryPromptResult),
      },
    ],
  }
}

export function duplicateNameAdapter(
  kind: 'tool' | 'prompt' | 'resource',
  log: InvocationLog = invocationLogFixture(),
): GovernedAdapter {
  const adapter = fullSurfaceAdapter(log)
  if (kind === 'tool') return { ...adapter, tools: [adapter.tools[0]!, adapter.tools[0]!] }
  if (kind === 'prompt') return { ...adapter, prompts: [adapter.prompts[0]!, adapter.prompts[0]!] }
  return { ...adapter, resources: [adapter.resources[0]!, adapter.resources[0]!] }
}

export function undeclaredScopeAdapter(): GovernedAdapter {
  const adapter = fullSurfaceAdapter()
  return {
    ...adapter,
    tools: [
      {
        ...adapter.tools[0]!,
        requiredScopes: { allOf: ['fixture:tool:write'] },
      },
    ],
  }
}

export function oidcMetadataFixture(settings: Settings = settingsFixture()): OidcMetadata {
  return {
    issuer: settings.authIssuer,
    authorization_endpoint: `${settings.authIssuer}authorize`,
    token_endpoint: `${settings.authIssuer}oauth/token`,
    jwks_uri: settings.jwksUrl,
  }
}
