import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import {
  ErrorCode,
  type CallToolResult,
  type GetPromptResult,
  type ReadResourceResult,
} from '@modelcontextprotocol/sdk/types.js'
import { describe, expect, test } from 'vitest'
import { createGovernedMcpRuntime } from '../../src/core/runtime.js'
import {
  fullSurfaceAdapter,
  invocationLogFixture,
  requestExtraFixture,
  settingsFixture,
} from '../support/fixtures.js'
import { captureStdout } from '../support/stdout.js'

type Handler = (
  request: unknown,
  extra: ReturnType<typeof requestExtraFixture>,
) => Promise<unknown> | unknown

describe('acceptance: direct-call-denied', () => {
  test('known hidden capabilities are denied without invoking handlers', async () => {
    const log = invocationLogFixture()
    const runtime = createGovernedMcpRuntime(fullSurfaceAdapter(log), settingsFixture())
    const handlers = requestHandlers(runtime.mcp)

    const { result, records } = await captureStdout(async () => ({
      tool: (await handlers.get('tools/call')?.(
        { method: 'tools/call', params: { name: 'fixture_ping', arguments: {} } },
        requestExtraFixture(),
      )) as CallToolResult,
      resource: await rejection<ReadResourceResult>(
        handlers.get('resources/read')?.(
          { method: 'resources/read', params: { uri: 'fixture://status' } },
          requestExtraFixture(),
        ),
      ),
      prompt: await rejection<GetPromptResult>(
        handlers.get('prompts/get')?.(
          { method: 'prompts/get', params: { name: 'fixture_summary' } },
          requestExtraFixture(),
        ),
      ),
    }))

    expect(result.tool.isError).toBe(true)
    expect(result.resource).toMatchObject({ code: ErrorCode.InvalidParams })
    expect(result.prompt).toMatchObject({ code: ErrorCode.InvalidParams })
    expect(log).toMatchObject({ tools: [], resources: [], prompts: [] })
    expect(records).toHaveLength(3)
    expect(records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'tool', capability: 'fixture_ping', decision: 'deny' }),
        expect.objectContaining({
          kind: 'resource',
          capability: 'fixture_status',
          decision: 'deny',
        }),
        expect.objectContaining({
          kind: 'prompt',
          capability: 'fixture_summary',
          decision: 'deny',
        }),
      ]),
    )
  })
})

function requestHandlers(mcp: McpServer): Map<string, Handler> {
  return (mcp.server as unknown as { _requestHandlers: Map<string, Handler> })._requestHandlers
}

async function rejection<T>(value: Promise<unknown> | unknown): Promise<unknown> {
  void (undefined as T | undefined)
  try {
    await value
    return null
  } catch (error) {
    return error
  }
}
