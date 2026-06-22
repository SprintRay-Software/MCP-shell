import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult, ListToolsResult } from '@modelcontextprotocol/sdk/types.js'
import type { Hono } from 'hono'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { createExampleAdapter } from '../src/adapters/example/index.js'
import { createApp } from '../src/app.js'
import { mcpBearerChallenge } from '../src/core/auth/discovery.js'
import type { AuthEnv } from '../src/core/auth/jwt.js'
import type { Settings } from '../src/core/config/settings.js'
import {
  FIXTURE_SCOPES,
  TOOL_SCOPE,
  fullSurfaceAdapter,
  invocationLogFixture,
  oidcMetadataFixture,
  settingsFixture,
} from './support/fixtures.js'
import { captureStdout } from './support/stdout.js'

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

  test('authenticates tools/call and audits allow and deny decisions', async () => {
    const settings = settingsFixture()
    const log = invocationLogFixture()
    const auth = await authFixture(settings)
    const app = createApp(settings, {
      adapter: fullSurfaceAdapter(log),
      verifier: auth.verifier,
    })
    const callParams = {
      name: 'fixture_ping',
      arguments: { message: 'hi', token: 'secret', authorization: 'Bearer secret' },
    }
    const allowToken = await auth.sign([TOOL_SCOPE])
    const denyToken = await auth.sign([])

    const {
      result: { allow, deny },
      records,
    } = await captureStdout(async () => {
      const allow = await mcpJsonRpc<CallToolResult>(
        app,
        { id: 1, method: 'tools/call', params: callParams },
        { authorization: `Bearer ${allowToken}`, 'x-request-id': 'allow-req' },
      )
      const deny = await mcpJsonRpc<CallToolResult>(
        app,
        { id: 2, method: 'tools/call', params: callParams },
        { authorization: `Bearer ${denyToken}`, 'x-request-id': 'deny-req' },
      )
      return { allow, deny }
    })

    expect(allow.res.status).toBe(200)
    expect(allow.message.jsonrpc).toBe('2.0')
    expect(allow.message.id).toBe(1)
    expect(allow.message.result?.content[0]).toMatchObject({
      type: 'text',
      text: '{"message":"pong"}',
    })
    expect(allow.message.error).toBeUndefined()

    expect(deny.res.status).toBe(200)
    expect(deny.message.jsonrpc).toBe('2.0')
    expect(deny.message.id).toBe(2)
    expect(deny.message.result?.isError).toBe(true)
    expect(deny.message.result?.content[0]).toMatchObject({
      type: 'text',
      text: 'forbidden: Forbidden',
    })
    expect(deny.message.error).toBeUndefined()

    expect(log.tools).toEqual(['allow-req'])
    expect(records).toHaveLength(2)

    const [allowRecord, denyRecord] = records
    expect(allowRecord).toMatchObject({
      event: 'mcp_capability_access',
      kind: 'tool',
      capability: 'fixture_ping',
      decision: 'allow',
      subject: 'auth0|subject',
      clientId: 'client-app',
      requestId: 'allow-req',
      requiredScopes: [TOOL_SCOPE],
      latencyMs: expect.any(Number),
    })
    expect(allowRecord).not.toHaveProperty('args')
    expect(denyRecord).toMatchObject({
      event: 'mcp_capability_access',
      kind: 'tool',
      capability: 'fixture_ping',
      decision: 'deny',
      subject: 'auth0|subject',
      clientId: 'client-app',
      requestId: 'deny-req',
      requiredScopes: [TOOL_SCOPE],
      error: 'missing_scope',
      args: { message: 'hi', token: '[Redacted]', authorization: '[Redacted]' },
      latencyMs: expect.any(Number),
    })
  })

  test('read-only example token cannot see or call admin probe and denial redacts token', async () => {
    const settings = settingsFixture()
    const auth = await authFixture(settings)
    const app = createApp(settings, {
      adapter: createExampleAdapter(),
      verifier: auth.verifier,
    })
    const readToken = await auth.sign(['example:read'])
    const headers = {
      authorization: `Bearer ${readToken}`,
      'x-request-id': 'example-deny-req',
    }

    const listed = await mcpJsonRpc<ListToolsResult>(app, { id: 1, method: 'tools/list' }, headers)
    expect(listed.message.result?.tools.map((tool) => tool.name)).not.toContain(
      'example_admin_probe',
    )

    const {
      result: { deny },
      records,
    } = await captureStdout(async () => {
      const deny = await mcpJsonRpc<CallToolResult>(
        app,
        {
          id: 2,
          method: 'tools/call',
          params: {
            name: 'example_admin_probe',
            arguments: { action: 'preview', token: 'secret-token' },
          },
        },
        headers,
      )
      return { deny }
    })

    expect(deny.res.status).toBe(200)
    expect(deny.message.result?.isError).toBe(true)
    expect(deny.message.result?.content[0]).toMatchObject({
      type: 'text',
      text: 'forbidden: Forbidden',
    })
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      event: 'mcp_capability_access',
      kind: 'tool',
      capability: 'example_admin_probe',
      decision: 'deny',
      subject: 'auth0|subject',
      clientId: 'client-app',
      requestId: 'example-deny-req',
      requiredScopes: ['example:admin'],
      error: 'missing_scope',
      args: { action: 'preview', token: '[Redacted]' },
      latencyMs: expect.any(Number),
    })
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

type GeneratedKeyPair = Awaited<ReturnType<typeof generateKeyPair>>
type JsonRpcMessage<T> = { jsonrpc: '2.0'; id: number; result?: T; error?: unknown }

async function authFixture(settings: Settings) {
  const keyPair = await generateKeyPair('RS256')
  const publicJwk = (await exportJWK(keyPair.publicKey)) as JWK
  publicJwk.kid = 'app-test-key'
  publicJwk.alg = 'RS256'
  publicJwk.use = 'sig'
  return {
    privateKey: keyPair.privateKey,
    verifier: createLocalJWKSet({ keys: [publicJwk] }),
    sign: (scopes: string[]) => signAppToken(keyPair.privateKey, settings, scopes),
  }
}

async function signAppToken(
  privateKey: GeneratedKeyPair['privateKey'],
  settings: Settings,
  scopes: string[],
): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({ permissions: scopes, scope: '', azp: 'client-app' })
    .setProtectedHeader({ alg: 'RS256', kid: 'app-test-key' })
    .setSubject('auth0|subject')
    .setIssuer(settings.authIssuer)
    .setAudience(settings.authAudience)
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(privateKey)
}

async function mcpJsonRpc<T>(
  app: Hono<AuthEnv>,
  body: { id: number; method: string; params?: unknown },
  headers: Record<string, string>,
): Promise<{ res: Response; message: JsonRpcMessage<T> }> {
  const res = await app.request('/mcp', {
    method: 'POST',
    headers: {
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: '2.0', ...body }),
  })
  return { res, message: parseSseMessage(await res.text()) as JsonRpcMessage<T> }
}

function parseSseMessage(text: string): unknown {
  const data = text
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data: '))
    .map((line) => line.slice('data: '.length))
    .join('\n')

  return JSON.parse(data) as unknown
}
