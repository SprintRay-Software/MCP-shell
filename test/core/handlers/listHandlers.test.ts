import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js'
import {
  type ListPromptsResult,
  type ListResourceTemplatesResult,
  type ListResourcesResult,
  type ListToolsResult,
  type ServerNotification,
  type ServerRequest,
} from '@modelcontextprotocol/sdk/types.js'
import { describe, expect, test } from 'vitest'
import { createCapabilityRegistry } from '../../../src/core/capabilityRegistry.js'
import { installListHandlers } from '../../../src/core/handlers/listHandlers.js'
import type { GovernedAdapter } from '../../../src/core/types.js'

type Extra = RequestHandlerExtra<ServerRequest, ServerNotification>
type Handler = (request: unknown, extra: Extra) => Promise<unknown> | unknown

describe('list handlers', () => {
  test('scope-filters all list outputs by request principal', async () => {
    const registry = createCapabilityRegistry(exampleAdapter())
    const mcp = new McpServer({ name: 'test', version: '0.1.0' })
    installListHandlers(mcp, registry)

    const tools = getHandler(mcp, 'tools/list')
    const resources = getHandler(mcp, 'resources/list')
    const templates = getHandler(mcp, 'resources/templates/list')
    const prompts = getHandler(mcp, 'prompts/list')

    const unscopedTools = (await tools({ method: 'tools/list' }, extra())) as ListToolsResult
    const scopedTools = (await tools(
      { method: 'tools/list' },
      extra(['example:tool:read']),
    )) as ListToolsResult
    const scopedResources = (await resources(
      { method: 'resources/list' },
      extra(['example:resource:read']),
    )) as ListResourcesResult
    const scopedTemplates = (await templates(
      { method: 'resources/templates/list' },
      extra(['example:resource:read']),
    )) as ListResourceTemplatesResult
    const scopedPrompts = (await prompts(
      { method: 'prompts/list' },
      extra(['example:prompt:read']),
    )) as ListPromptsResult

    expect(unscopedTools.tools).toEqual([])
    expect(scopedTools.tools.map((tool) => tool.name)).toEqual(['example_ping'])
    expect(scopedResources.resources.map((resource) => resource.name)).toEqual([
      'example_status',
      'example_item_1',
    ])
    expect(scopedTemplates.resourceTemplates.map((template) => template.name)).toEqual([
      'example_item',
    ])
    expect(scopedPrompts.prompts.map((prompt) => prompt.name)).toEqual(['example_summary'])
  })
})

function getHandler(mcp: McpServer, method: string): Handler {
  const server = mcp.server as unknown as { _requestHandlers: Map<string, Handler> }
  const handler = server._requestHandlers.get(method)
  if (!handler) {
    throw new Error(`missing handler:${method}`)
  }
  return handler
}

function extra(scopes: string[] = []): Extra {
  return {
    signal: new AbortController().signal,
    requestId: 'rpc-1',
    authInfo:
      scopes.length > 0
        ? { token: 'token', clientId: 'client-1', scopes, extra: { claims: { sub: 'user-1' } } }
        : undefined,
    requestInfo: { headers: { 'x-request-id': 'req-1' } },
    sendNotification: async () => {},
    sendRequest: async () => {
      throw new Error('unexpected sendRequest')
    },
  }
}

function exampleAdapter(): GovernedAdapter {
  return {
    id: 'example',
    namespace: 'example',
    version: '0.1.0',
    declaredScopes: ['example:tool:read', 'example:resource:read', 'example:prompt:read'],
    tools: [
      {
        name: 'example_ping',
        requiredScopes: { allOf: ['example:tool:read'] },
        handler: () => ({ ok: true }),
      },
    ],
    resources: [
      {
        name: 'example_status',
        uri: 'mcp-shell://example/status',
        requiredScopes: { allOf: ['example:resource:read'] },
        read: (uri) => ({ contents: [{ uri: uri.href, text: 'ok' }] }),
      },
    ],
    resourceTemplates: [
      {
        name: 'example_item',
        uriTemplate: 'mcp-shell://example/items/{id}',
        requiredScopes: { allOf: ['example:resource:read'] },
        list: () => ({
          resources: [{ name: 'example_item_1', uri: 'mcp-shell://example/items/1' }],
        }),
        read: (uri) => ({ contents: [{ uri: uri.href, text: 'ok' }] }),
      },
    ],
    prompts: [
      {
        name: 'example_summary',
        requiredScopes: { allOf: ['example:prompt:read'] },
        get: () => ({
          messages: [{ role: 'user', content: { type: 'text', text: 'Summarize status' } }],
        }),
      },
    ],
  }
}
