import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js'
import {
  ErrorCode,
  type GetPromptResult,
  type ServerNotification,
  type ServerRequest,
} from '@modelcontextprotocol/sdk/types.js'
import { describe, expect, test } from 'vitest'
import { z } from 'zod'
import { createCapabilityRegistry } from '../../../src/core/capabilityRegistry.js'
import { installPromptHandler } from '../../../src/core/handlers/promptHandler.js'
import type { GovernedAdapter } from '../../../src/core/types.js'
import { captureStdout } from '../../support/stdout.js'

type Extra = RequestHandlerExtra<ServerRequest, ServerNotification>
type Handler = (request: unknown, extra: Extra) => Promise<unknown> | unknown

describe('prompt handler', () => {
  test('denies under-scoped prompts without invoking the adapter', async () => {
    const gets: string[] = []
    const get = install(exampleAdapter(gets))

    await expect(
      mutedAudit(() =>
        get(
          {
            method: 'prompts/get',
            params: { name: 'example_summary', arguments: { topic: 'ops' } },
          },
          extra(),
        ),
      ),
    ).rejects.toMatchObject({ code: ErrorCode.InvalidParams })
    expect(gets).toEqual([])
  })

  test('parses args and dispatches authorized prompts', async () => {
    const gets: string[] = []
    const get = install(exampleAdapter(gets))

    const result = (await mutedAudit(() =>
      get(
        { method: 'prompts/get', params: { name: 'example_summary', arguments: { topic: 'ops' } } },
        extra(['example:prompt:read']),
      ),
    )) as GetPromptResult

    expect(result.messages[0]).toMatchObject({
      role: 'user',
      content: { type: 'text', text: 'Summarize ops' },
    })
    expect(gets).toEqual(['ops:req-1'])
  })

  test('rethrows prompt errors after emitting error audit', async () => {
    const adapter = exampleAdapter([])
    const get = install({
      ...adapter,
      prompts: [
        {
          ...adapter.prompts[0]!,
          get: () => {
            throw new Error('prompt boom')
          },
        },
      ],
    })

    const { records } = await captureStdout(async () => {
      await expect(
        get(
          {
            method: 'prompts/get',
            params: { name: 'example_summary', arguments: { topic: 'ops', token: 'secret' } },
          },
          extra(['example:prompt:read']),
        ),
      ).rejects.toThrow('prompt boom')
    })

    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      event: 'mcp_capability_access',
      kind: 'prompt',
      capability: 'example_summary',
      decision: 'error',
      subject: 'user-1',
      clientId: 'client-1',
      requestId: 'req-1',
      requiredScopes: ['example:prompt:read'],
      error: 'prompt boom',
      args: { topic: 'ops', token: '[Redacted]' },
      latencyMs: expect.any(Number),
    })
  })

  test('throws invalid params for unknown prompts and invalid args', async () => {
    const gets: string[] = []
    const get = install(exampleAdapter(gets))

    await expect(
      get(
        { method: 'prompts/get', params: { name: 'example_missing' } },
        extra(['example:prompt:read']),
      ),
    ).rejects.toMatchObject({ code: ErrorCode.InvalidParams })

    await expect(
      mutedAudit(() =>
        get(
          { method: 'prompts/get', params: { name: 'example_summary', arguments: {} } },
          extra(['example:prompt:read']),
        ),
      ),
    ).rejects.toMatchObject({ code: ErrorCode.InvalidParams })
    expect(gets).toEqual([])
  })
})

function install(adapter: GovernedAdapter): Handler {
  const mcp = new McpServer({ name: 'test', version: '0.1.0' })
  installPromptHandler(mcp, createCapabilityRegistry(adapter))
  return getHandler(mcp, 'prompts/get')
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

function exampleAdapter(gets: string[]): GovernedAdapter {
  const argsSchema = { topic: z.string() }

  return {
    id: 'example',
    namespace: 'example',
    version: '0.1.0',
    declaredScopes: ['example:prompt:read'],
    tools: [],
    resources: [],
    prompts: [
      {
        name: 'example_summary',
        requiredScopes: { allOf: ['example:prompt:read'] },
        argsSchema,
        get: (args, ctx) => {
          if (!args) {
            throw new Error('missing args')
          }
          gets.push(`${args.topic}:${ctx.requestId}`)
          return {
            messages: [
              { role: 'user', content: { type: 'text', text: `Summarize ${args.topic}` } },
            ],
          }
        },
      },
    ],
  }
}
