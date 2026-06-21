import { Hono } from 'hono'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose'
import { beforeAll, describe, expect, test, vi } from 'vitest'
import { mcpBearerChallenge } from '../../../src/core/auth/discovery.js'
import {
  authMiddleware,
  verifyAuth0AccessToken,
  type AuthEnv,
  type JwtVerifier,
} from '../../../src/core/auth/jwt.js'
import { principalFromAuthInfo } from '../../../src/core/auth/principal.js'
import { loadSettings } from '../../../src/core/config/settings.js'

const settings = loadSettings({
  MCP_SHELL_PUBLIC_BASE_URL: 'https://example.mcp.dev',
  MCP_SHELL_AUTH_ISSUER: 'https://issuer.example.com/',
  MCP_SHELL_AUTH_AUDIENCE: 'https://mcp-shell.local',
  MCP_SHELL_JWKS_URL: 'https://issuer.example.com/.well-known/jwks.json',
})

type GeneratedKeyPair = Awaited<ReturnType<typeof generateKeyPair>>

let privateKey: GeneratedKeyPair['privateKey']
let publicJwk: JWK
let verifier: JwtVerifier

beforeAll(async () => {
  const keyPair = await generateKeyPair('RS256')
  privateKey = keyPair.privateKey
  publicJwk = (await exportJWK(keyPair.publicKey)) as JWK
  publicJwk.kid = 'test-key'
  publicJwk.alg = 'RS256'
  publicJwk.use = 'sig'
  verifier = createLocalJWKSet({ keys: [publicJwk] })
})

describe('Auth0 JWT verifier', () => {
  test('maps permissions and scope claims into deduped AuthInfo scopes', async () => {
    const token = await signToken({
      permissions: ['example:read', 'example:admin'],
      scope: 'example:read example:extra',
    })

    const authInfo = await verifyAuth0AccessToken(token, settings, verifier)
    const principal = principalFromAuthInfo(authInfo)

    expect(authInfo.token).toBe(token)
    expect(authInfo.clientId).toBe('client-app')
    expect(authInfo.scopes).toEqual(['example:admin', 'example:extra', 'example:read'])
    expect(authInfo.expiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000))
    expect(authInfo.extra?.resource).toBe(settings.authAudience)
    expect(principal?.subject).toBe('auth0|subject')
    expect(principal?.clientId).toBe('client-app')
    expect(principal?.scopes.has('example:read')).toBe(true)
  })

  test('fetches JWKS through the default verifier path', async () => {
    const jwksSettings = loadSettings({
      MCP_SHELL_PUBLIC_BASE_URL: 'https://example.mcp.dev',
      MCP_SHELL_AUTH_ISSUER: 'https://issuer.example.com/',
      MCP_SHELL_AUTH_AUDIENCE: 'https://mcp-shell.local',
      MCP_SHELL_JWKS_URL: 'https://issuer.example.com/.well-known/jwks.default-path.json',
    })
    const originalFetch = globalThis.fetch
    const fetchMock = vi.fn(async (input: Parameters<typeof fetch>[0]) => {
      const url = input instanceof Request ? input.url : String(input)
      expect(url).toBe(jwksSettings.jwksUrl)
      return new Response(JSON.stringify({ keys: [publicJwk] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })

    globalThis.fetch = fetchMock as typeof fetch
    try {
      const token = await signToken({ permissions: ['example:read'] })
      const authInfo = await verifyAuth0AccessToken(token, jwksSettings)
      const principal = principalFromAuthInfo(authInfo)

      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(authInfo.token).toBe(token)
      expect(authInfo.clientId).toBe('client-app')
      expect(authInfo.scopes).toEqual(['example:read'])
      expect(authInfo.extra?.resource).toBe(jwksSettings.authAudience)
      expect(principal?.subject).toBe('auth0|subject')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test.each([
    ['wrong issuer', () => signToken({ issuer: 'https://wrong.example.com/' })],
    ['wrong audience', () => signToken({ audience: 'https://wrong-audience.example.com' })],
    ['expired', () => signToken({ expiresAt: Math.floor(Date.now() / 1000) - 30 })],
    ['malformed', async () => 'not-a-jwt'],
  ])('fails closed for %s tokens without echoing the token', async (_name, makeToken) => {
    const token = await makeToken()

    await expect(verifyAuth0AccessToken(token, settings, verifier)).rejects.toSatisfy(
      (error: unknown) => !String(error).includes(token),
    )
  })

  test('returns the exact MCP challenge for missing tokens', async () => {
    const app = authedTestApp()
    const res = await app.request('/mcp')

    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toBe(mcpBearerChallenge(settings))
    expect(await res.text()).toBe('Unauthorized')
  })

  test('returns the exact MCP challenge for invalid tokens without echoing token text', async () => {
    const token = await signToken({ audience: 'https://wrong-audience.example.com' })
    const app = authedTestApp()
    const res = await app.request('/mcp', {
      headers: { authorization: `Bearer ${token}` },
    })
    const body = await res.text()

    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toBe(mcpBearerChallenge(settings))
    expect(body).toBe('Unauthorized')
    expect(body).not.toContain(token)
    expect(res.headers.get('www-authenticate')).not.toContain(token)
  })

  test('sets Hono auth and principal on success', async () => {
    const token = await signToken()
    const app = authedTestApp()
    const res = await app.request('/mcp', {
      headers: { authorization: `Bearer ${token}` },
    })

    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({
      subject: 'auth0|subject',
      scopes: ['example:read'],
    })
  })
})

function authedTestApp(): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>()
  app.use('/mcp', authMiddleware(settings, verifier))
  app.get('/mcp', (c) =>
    c.json({
      subject: c.get('principal')?.subject,
      scopes: c.get('auth').scopes,
    }),
  )
  return app
}

async function signToken(
  options: {
    issuer?: string
    audience?: string
    expiresAt?: number
    permissions?: string[]
    scope?: string
  } = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({
    permissions: options.permissions ?? ['example:read'],
    scope: options.scope ?? '',
    azp: 'client-app',
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setSubject('auth0|subject')
    .setIssuer(options.issuer ?? settings.authIssuer)
    .setAudience(options.audience ?? settings.authAudience)
    .setIssuedAt(now)
    .setExpirationTime(options.expiresAt ?? now + 3600)
    .sign(privateKey)
}
