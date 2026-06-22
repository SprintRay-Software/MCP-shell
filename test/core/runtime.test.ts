import type { StreamableHTTPTransport } from '@hono/mcp'
import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js'
import {
  type ListToolsResult,
  type ServerNotification,
  type ServerRequest,
} from '@modelcontextprotocol/sdk/types.js'
import { describe, expect, test } from 'vitest'
import { createGovernedMcpRuntime } from '../../src/core/runtime.js'
import type { Settings } from '../../src/core/config/settings.js'
import type { GovernedAdapter } from '../../src/core/types.js'

type Extra = RequestHandlerExtra<ServerRequest, ServerNotification>
type Handler = (request: unknown, extra: Extra) => Promise<unknown> | unknown

describe('governed MCP runtime', () => {
  test('assembles registry, transport, and split low-level handlers', async () => {
    const runtime = createGovernedMcpRuntime(exampleAdapter(), settings)
    const handlers = requestHandlers(runtime.mcp.server)

    expect(runtime.registry.tools.has('example_ping')).toBe(true)
    expect(runtime.transport).toBeDefined()
    expect(Object.hasOwn(runtime.transport as StreamableHTTPTransport, 'sessionId')).toBe(true)
    expect([...handlers.keys()].sort()).toEqual(
      expect.arrayContaining([
        'prompts/get',
        'prompts/list',
        'resources/list',
        'resources/read',
        'resources/templates/list',
        'tools/call',
        'tools/list',
      ]),
    )

    const listTools = handlers.get('tools/list')
    if (!listTools) {
      throw new Error('missing tools/list')
    }

    const unscoped = (await listTools({ method: 'tools/list' }, extra())) as ListToolsResult
    expect(unscoped.tools).toEqual([])
  })
})

function requestHandlers(server: unknown): Map<string, Handler> {
  return (server as { _requestHandlers: Map<string, Handler> })._requestHandlers
}

function extra(): Extra {
  return {
    signal: new AbortController().signal,
    requestId: 'rpc-1',
    requestInfo: { headers: { 'x-request-id': 'req-1' } },
    sendNotification: async () => {},
    sendRequest: async () => {
      throw new Error('unexpected sendRequest')
    },
  }
}

const settings: Settings = {
  serviceName: 'mcp-shell-test',
  resourceName: 'mcp-shell-test',
  environment: 'test',
  version: '0.1.0',
  publicBaseUrl: 'http://localhost:8000',
  mcpPath: '/mcp',
  authIssuer: 'https://example.auth0.com/',
  authAudience: 'https://mcp-shell.local',
  jwksUrl: 'https://example.auth0.com/.well-known/jwks.json',
  auth0OpenidConfigurationUrl: 'https://example.auth0.com/.well-known/openid-configuration',
  requireAuth: true,
  allowExampleAdapter: false,
  strictAcceptHeader: true,
  bindHost: '127.0.0.1',
  port: 8000,
}

function exampleAdapter(): GovernedAdapter {
  return {
    id: 'example',
    namespace: 'example',
    version: '0.1.0',
    declaredScopes: ['example:tool:read'],
    tools: [
      {
        name: 'example_ping',
        requiredScopes: { allOf: ['example:tool:read'] },
        handler: () => ({ ok: true }),
      },
    ],
    resources: [],
    prompts: [],
  }
}
