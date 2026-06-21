import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js'
import {
  ErrorCode,
  type ReadResourceResult,
  type ServerNotification,
  type ServerRequest,
} from '@modelcontextprotocol/sdk/types.js'
import { describe, expect, test } from 'vitest'
import { createCapabilityRegistry } from '../../../src/core/capabilityRegistry.js'
import { installResourceHandler } from '../../../src/core/handlers/resourceHandler.js'
import type { GovernedAdapter } from '../../../src/core/types.js'
import { captureStdout } from '../../support/stdout.js'

type Extra = RequestHandlerExtra<ServerRequest, ServerNotification>
type Handler = (request: unknown, extra: Extra) => Promise<unknown> | unknown

describe('resource handler', () => {
  test('denies under-scoped reads without invoking the adapter', async () => {
    const reads: string[] = []
    const read = install(exampleAdapter(reads))

    await expect(
      mutedAudit(() =>
        read({ method: 'resources/read', params: { uri: 'mcp-shell://example/status' } }, extra()),
      ),
    ).rejects.toMatchObject({ code: ErrorCode.InvalidParams })
    expect(reads).toEqual([])
  })

  test('dispatches authorized fixed and template reads', async () => {
    const reads: string[] = []
    const read = install(exampleAdapter(reads))

    const fixed = (await mutedAudit(() =>
      read(
        { method: 'resources/read', params: { uri: 'mcp-shell://example/status' } },
        extra(['example:resource:read']),
      ),
    )) as ReadResourceResult
    const templated = (await mutedAudit(() =>
      read(
        { method: 'resources/read', params: { uri: 'mcp-shell://example/items/7' } },
        extra(['example:resource:read']),
      ),
    )) as ReadResourceResult

    expect(fixed.contents[0]).toMatchObject({ uri: 'mcp-shell://example/status', text: 'status' })
    expect(templated.contents[0]).toMatchObject({
      uri: 'mcp-shell://example/items/7',
      text: 'item:7',
    })
    expect(reads).toEqual(['fixed:req-1', 'template:7:req-1'])
  })

  test('rethrows fixed resource errors after emitting error audit', async () => {
    const adapter = exampleAdapter([])
    const read = install({
      ...adapter,
      resources: [
        {
          ...adapter.resources[0]!,
          read: () => {
            throw new Error('resource boom')
          },
        },
      ],
    })

    const { records } = await captureStdout(async () => {
      await expect(
        read(
          { method: 'resources/read', params: { uri: 'mcp-shell://example/status' } },
          extra(['example:resource:read']),
        ),
      ).rejects.toThrow('resource boom')
    })

    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      event: 'mcp_capability_access',
      kind: 'resource',
      capability: 'example_status',
      decision: 'error',
      subject: 'user-1',
      clientId: 'client-1',
      requestId: 'req-1',
      requiredScopes: ['example:resource:read'],
      error: 'resource boom',
      latencyMs: expect.any(Number),
    })
    expect(records[0]).not.toHaveProperty('args')
  })

  test('throws invalid params for unknown resources', async () => {
    const read = install(exampleAdapter([]))

    await expect(
      read(
        { method: 'resources/read', params: { uri: 'mcp-shell://example/missing' } },
        extra(['example:resource:read']),
      ),
    ).rejects.toMatchObject({ code: ErrorCode.InvalidParams })
  })
})

function install(adapter: GovernedAdapter): Handler {
  const mcp = new McpServer({ name: 'test', version: '0.1.0' })
  installResourceHandler(mcp, createCapabilityRegistry(adapter))
  return getHandler(mcp, 'resources/read')
}

function getHandler(mcp: McpServer, method: string): Handler {
  const server = mcp.server as unknown as { _requestHandlers: Map<string, Handler> }
  const handler = server._requestHandlers.get(method)
  if (!handler) {
    throw new Error(`missing handler:${method}`)
  }
  return handler
}

async function mutedAudit<T>(callback: () => Promise<T> | T): Promise<T> {
  const originalWrite = process.stdout.write
  process.stdout.write = (() => true) as typeof process.stdout.write
  try {
    return await callback()
  } finally {
    process.stdout.write = originalWrite
  }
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

function exampleAdapter(reads: string[]): GovernedAdapter {
  return {
    id: 'example',
    namespace: 'example',
    version: '0.1.0',
    declaredScopes: ['example:resource:read'],
    tools: [],
    resources: [
      {
        name: 'example_status',
        uri: 'mcp-shell://example/status',
        requiredScopes: { allOf: ['example:resource:read'] },
        read: (uri, ctx) => {
          reads.push(`fixed:${ctx.requestId}`)
          return { contents: [{ uri: uri.href, text: 'status' }] }
        },
      },
    ],
    resourceTemplates: [
      {
        name: 'example_item',
        uriTemplate: 'mcp-shell://example/items/{id}',
        requiredScopes: { allOf: ['example:resource:read'] },
        read: (uri, variables, ctx) => {
          reads.push(`template:${String(variables.id)}:${ctx.requestId}`)
          return { contents: [{ uri: uri.href, text: `item:${String(variables.id)}` }] }
        },
      },
    ],
    prompts: [],
  }
}
