import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type {
  ListPromptsResult,
  ListResourceTemplatesResult,
  ListResourcesResult,
  ListToolsResult,
} from '@modelcontextprotocol/sdk/types.js'
import { describe, expect, test } from 'vitest'
import { createGovernedMcpRuntime } from '../../src/core/runtime.js'
import {
  PROMPT_SCOPE,
  RESOURCE_SCOPE,
  TOOL_SCOPE,
  fullSurfaceAdapter,
  requestExtraFixture,
  settingsFixture,
} from '../support/fixtures.js'

type Handler = (
  request: unknown,
  extra: ReturnType<typeof requestExtraFixture>,
) => Promise<unknown> | unknown

describe('acceptance: list-hides-without-scope', () => {
  test('list endpoints hide scoped capabilities and reveal only matching scoped kinds', async () => {
    const handlers = requestHandlers(
      createGovernedMcpRuntime(fullSurfaceAdapter(), settingsFixture()).mcp,
    )

    await expectVisible(handlers, [], {
      tools: [],
      resources: [],
      templates: [],
      prompts: [],
    })
    await expectVisible(handlers, [TOOL_SCOPE], {
      tools: ['fixture_ping'],
      resources: [],
      templates: [],
      prompts: [],
    })
    await expectVisible(handlers, [RESOURCE_SCOPE], {
      tools: [],
      resources: ['fixture_status', 'fixture_item_demo'],
      templates: ['fixture_item'],
      prompts: [],
    })
    await expectVisible(handlers, [PROMPT_SCOPE], {
      tools: [],
      resources: [],
      templates: [],
      prompts: ['fixture_summary'],
    })
  })
})

async function expectVisible(
  handlers: Map<string, Handler>,
  scopes: string[],
  expected: { tools: string[]; resources: string[]; templates: string[]; prompts: string[] },
): Promise<void> {
  const extra = requestExtraFixture(scopes)
  const tools = (await handlers.get('tools/list')?.(
    { method: 'tools/list' },
    extra,
  )) as ListToolsResult
  const resources = (await handlers.get('resources/list')?.(
    { method: 'resources/list' },
    extra,
  )) as ListResourcesResult
  const templates = (await handlers.get('resources/templates/list')?.(
    { method: 'resources/templates/list' },
    extra,
  )) as ListResourceTemplatesResult
  const prompts = (await handlers.get('prompts/list')?.(
    { method: 'prompts/list' },
    extra,
  )) as ListPromptsResult

  expect(tools.tools.map((tool) => tool.name)).toEqual(expected.tools)
  expect(resources.resources.map((resource) => resource.name)).toEqual(expected.resources)
  expect(templates.resourceTemplates.map((template) => template.name)).toEqual(expected.templates)
  expect(prompts.prompts.map((prompt) => prompt.name)).toEqual(expected.prompts)
}

function requestHandlers(mcp: McpServer): Map<string, Handler> {
  return (mcp.server as unknown as { _requestHandlers: Map<string, Handler> })._requestHandlers
}
