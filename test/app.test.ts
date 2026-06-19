import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ListToolsResult } from '@modelcontextprotocol/sdk/types.js'
import type { Hono } from 'hono'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { mcpBearerChallenge } from '../src/core/auth/discovery.js'
import type { AuthEnv } from '../src/core/auth/jwt.js'
import {
  FIXTURE_SCOPES,
  fullSurfaceAdapter,
  oidcMetadataFixture,
  settingsFixture,
} from './support/fixtures.js'

describe('app composition root', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('adapter injection changes discovery scopes', async () => {
    const settings = settingsFixture()
    const app = createApp(settings, {
      adapter: fullSurfaceAdapter(),
      fetchOidc: async () => oidcMetadataFixture(settings),
    })
    const res = await app.request('/.well-known/oauth-authorization-server')
    const body = (await res.json()) as { scopes_supported: string[] }

    expect(res.status).toBe(200)
    expect(body.scopes_supported).toEqual([...FIXTURE_SCOPES].sort())
  })

  test('/health and /ready are public', async () => {
    const app = createApp(settingsFixture({ requireAuth: true }), {
      adapter: fullSurfaceAdapter(),
    })

    expect((await app.request('/health')).status).toBe(200)
    expect((await app.request('/ready')).status).toBe(200)
  })

  test('/mcp returns the bearer challenge when auth is required', async () => {
    const settings = settingsFixture({ requireAuth: true })
    const app = createApp(settings, { adapter: fullSurfaceAdapter() })
    const res = await app.request('/mcp')

    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toBe(mcpBearerChallenge(settings))
    expect(await res.text()).toBe('Unauthorized')
  })

  test('requireAuth=false still hides scoped capabilities without authInfo', async () => {
    const app = createApp(settingsFixture({ requireAuth: false }), {
      adapter: fullSurfaceAdapter(),
    })
    const result = await mcpRequest<ListToolsResult>(app, 'tools/list')

    expect(result.tools).toEqual([])
  })

  test('runtime connects once across multiple MCP requests', async () => {
    const connect = vi.spyOn(McpServer.prototype, 'connect')
    const app = createApp(settingsFixture({ requireAuth: false }), {
      adapter: fullSurfaceAdapter(),
    })

    await mcpRequest<ListToolsResult>(app, 'tools/list', 1)
    await mcpRequest<ListToolsResult>(app, 'tools/list', 2)

    expect(connect).toHaveBeenCalledTimes(1)
  })
})

async function mcpRequest<T>(app: Hono<AuthEnv>, method: string, id = 1): Promise<T> {
  const res = await app.request('/mcp', {
    method: 'POST',
    headers: {
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id, method }),
  })

  expect(res.status).toBe(200)
  const message = parseSseMessage(await res.text()) as { result: T }
  return message.result
}

function parseSseMessage(text: string): unknown {
  const data = text
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data: '))
    .map((line) => line.slice('data: '.length))
    .join('\n')

  return JSON.parse(data) as unknown
}
