import { describe, expect, test } from 'vitest'
import {
  discoveryRoutes,
  mcpBearerChallenge,
  mcpResourceUrl,
  protectedResourceMetadataUrl,
  type OidcMetadata,
} from '../../../src/core/auth/discovery.js'
import { loadSettings } from '../../../src/core/config/settings.js'

const settings = loadSettings({
  MCP_SHELL_PUBLIC_BASE_URL: 'https://example.mcp.dev',
  MCP_SHELL_RESOURCE_NAME: 'Example MCP',
  MCP_SHELL_AUTH_ISSUER: 'https://issuer.example.com/',
  MCP_SHELL_AUTH_AUDIENCE: 'https://mcp-shell.local',
})
const scopesSupported = ['example:read', 'example:admin']
const oidc: OidcMetadata = {
  issuer: settings.authIssuer,
  authorization_endpoint: 'https://issuer.example.com/authorize',
  token_endpoint: 'https://issuer.example.com/oauth/token',
  registration_endpoint: 'https://issuer.example.com/oidc/register',
  revocation_endpoint: 'https://issuer.example.com/oauth/revoke',
  jwks_uri: 'https://issuer.example.com/.well-known/jwks.json',
  token_endpoint_auth_methods_supported: ['client_secret_post', 'none'],
}

describe('Auth0 discovery', () => {
  test('builds the path-specific MCP bearer challenge', () => {
    expect(protectedResourceMetadataUrl(settings)).toBe(
      'https://example.mcp.dev/.well-known/oauth-protected-resource/mcp',
    )
    expect(mcpResourceUrl(settings).href).toBe('https://example.mcp.dev/mcp')
    expect(mcpBearerChallenge(settings)).toBe(
      'Bearer resource_metadata="https://example.mcp.dev/.well-known/oauth-protected-resource/mcp"',
    )
  })

  test('serves protected resource metadata with injected scopes', async () => {
    const app = discoveryRoutes(settings, { fetchOidc: async () => oidc, scopesSupported })
    const res = await app.request('/.well-known/oauth-protected-resource/mcp')

    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      resource: string
      authorization_servers: string[]
      scopes_supported: string[]
      resource_name: string
    }

    expect(body.resource).toBe('https://example.mcp.dev/mcp')
    expect(body.authorization_servers).toContain(settings.authIssuer)
    expect(body.scopes_supported).toEqual(scopesSupported)
    expect(body.resource_name).toBe('Example MCP')
  })

  test('serves authorization-server metadata from injected OIDC metadata', async () => {
    const app = discoveryRoutes(settings, {
      scopesSupported,
      fetchOidc: async (url) => {
        expect(url).toBe(settings.auth0OpenidConfigurationUrl)
        return oidc
      },
    })

    const res = await app.request('/.well-known/oauth-authorization-server')

    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      token_endpoint: string
      registration_endpoint: string
      revocation_endpoint: string
      jwks_uri: string
      response_types_supported: string[]
      code_challenge_methods_supported: string[]
      grant_types_supported: string[]
      scopes_supported: string[]
    }

    expect(body.token_endpoint).toBe('https://issuer.example.com/oauth/token')
    expect(body.registration_endpoint).toBe('https://issuer.example.com/oidc/register')
    expect(body.revocation_endpoint).toBe('https://issuer.example.com/oauth/revoke')
    expect(body.jwks_uri).toBe('https://issuer.example.com/.well-known/jwks.json')
    expect(body.response_types_supported).toEqual(['code'])
    expect(body.code_challenge_methods_supported).toEqual(['S256'])
    expect(body.grant_types_supported).toEqual(['authorization_code', 'refresh_token'])
    expect(body.scopes_supported).toEqual(scopesSupported)
  })

  test('redirects the bare protected-resource alias to the MCP-specific metadata URL', async () => {
    const app = discoveryRoutes(settings, { fetchOidc: async () => oidc, scopesSupported })
    const res = await app.request('/.well-known/oauth-protected-resource')

    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(
      'https://example.mcp.dev/.well-known/oauth-protected-resource/mcp',
    )
  })
})
