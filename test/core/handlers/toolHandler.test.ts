import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js'
import {
  ErrorCode,
  type CallToolResult,
  type ServerNotification,
  type ServerRequest,
} from '@modelcontextprotocol/sdk/types.js'
import { describe, expect, test } from 'vitest'
import { z } from 'zod'
import { createCapabilityRegistry } from '../../../src/core/capabilityRegistry.js'
import { installToolHandler } from '../../../src/core/handlers/toolHandler.js'
import type { GovernedAdapter } from '../../../src/core/types.js'
import { captureStdout } from '../../support/stdout.js'

type Extra = RequestHandlerExtra<ServerRequest, ServerNotification>
type Handler = (request: unknown, extra: Extra) => Promise<unknown> | unknown

describe('tool handler', () => {
  test('returns forbidden and does not invoke handlers for under-scoped calls', async () => {
    const calls: string[] = []
    const call = install(exampleAdapter(calls))

    const result = (await mutedAudit(() =>
      call(
        { method: 'tools/call', params: { name: 'example_ping', arguments: { message: 'hi' } } },
        extra(),
      ),
    )) as CallToolResult

    expect(result.isError).toBe(true)
    expect(result.content[0]).toMatchObject({ type: 'text', text: 'forbidden: Forbidden' })
    expect(calls).toEqual([])
  })

  test('parses args, passes context, and dispatches authorized calls', async () => {
    const calls: string[] = []
    const call = install(exampleAdapter(calls))

    const result = (await mutedAudit(() =>
      call(
        { method: 'tools/call', params: { name: 'example_ping', arguments: { message: 'hi' } } },
        extra(['example:tool:read']),
      ),
    )) as CallToolResult

    expect(result.content[0]).toMatchObject({ type: 'text', text: '{"message":"hi"}' })
    expect(calls).toEqual(['hi:req-1'])
  })

  test('returns tool_error and emits error audit when the handler throws', async () => {
    const adapter = exampleAdapter([])
    const call = install({
      ...adapter,
      tools: [
        {
          ...adapter.tools[0]!,
          handler: () => {
            throw new Error('adapter boom')
          },
        },
      ],
    })

    const { result, records } = await captureStdout(() =>
      call(
        {
          method: 'tools/call',
          params: { name: 'example_ping', arguments: { message: 'hi', token: 'secret' } },
        },
        extra(['example:tool:read']),
      ),
    )
    const toolResult = result as CallToolResult

    expect(toolResult.isError).toBe(true)
    expect(toolResult.content[0]).toMatchObject({
      type: 'text',
      text: 'tool_error: adapter boom',
    })
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      event: 'mcp_capability_access',
      kind: 'tool',
      capability: 'example_ping',
      decision: 'error',
      subject: 'user-1',
      clientId: 'client-1',
      requestId: 'req-1',
      requiredScopes: ['example:tool:read'],
      error: 'adapter boom',
      args: { message: 'hi', token: '[Redacted]' },
      latencyMs: expect.any(Number),
    })
  })

  test('throws invalid params for unknown tools and rejects invalid args without invoking', async () => {
    const calls: string[] = []
    const call = install(exampleAdapter(calls))

    await expect(
      call(
        { method: 'tools/call', params: { name: 'example_missing' } },
        extra(['example:tool:read']),
      ),
    ).rejects.toMatchObject({ code: ErrorCode.InvalidParams })

    const result = (await mutedAudit(() =>
      call(
        { method: 'tools/call', params: { name: 'example_ping', arguments: {} } },
        extra(['example:tool:read']),
      ),
    )) as CallToolResult

    expect(result.isError).toBe(true)
    expect(calls).toEqual([])
  })
})

function install(adapter: GovernedAdapter): Handler {
  const mcp = new McpServer({ name: 'test', version: '0.1.0' })
  installToolHandler(mcp, createCapabilityRegistry(adapter))
  return getHandler(mcp, 'tools/call')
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

function exampleAdapter(calls: string[]): GovernedAdapter {
  const inputSchema = { message: z.string() }

  return {
    id: 'example',
    namespace: 'example',
    version: '0.1.0',
    declaredScopes: ['example:tool:read'],
    tools: [
      {
        name: 'example_ping',
        requiredScopes: { allOf: ['example:tool:read'] },
        inputSchema,
        handler: (args, ctx) => {
          calls.push(`${args.message}:${ctx.requestId}`)
          return { message: args.message }
        },
      },
    ],
    resources: [],
    prompts: [],
  }
}
