import { simpleMcpAuthRouter } from '@hono/mcp'
import type { OAuthMetadata } from '@modelcontextprotocol/sdk/shared/auth.js'
import { Hono } from 'hono'
import type { Settings } from '../config/settings.js'

export type OidcMetadata = Record<string, unknown>

export interface DiscoveryOptions {
  fetchOidc?: (url: string) => Promise<OidcMetadata>
  scopesSupported: readonly string[]
}

type Auth0AuthorizationServerMetadata = OAuthMetadata & {
  jwks_uri: string
}

export function protectedResourceMetadataUrl(settings: Settings): string {
  return new URL(`/.well-known/oauth-protected-resource${settings.mcpPath}`, settings.publicBaseUrl)
    .href
}

export function mcpResourceUrl(settings: Settings): URL {
  return new URL(settings.mcpPath, settings.publicBaseUrl)
}

export function mcpBearerChallenge(settings: Settings): string {
  return `Bearer resource_metadata="${protectedResourceMetadataUrl(settings)}"`
}

export function discoveryRoutes(settings: Settings, options: DiscoveryOptions): Hono {
  const app = new Hono()

  app.get('/.well-known/oauth-authorization-server', async (c) =>
    c.json(await auth0AuthorizationServerMetadata(settings, options)),
  )

  app.route(
    '/',
    simpleMcpAuthRouter({
      issuer: settings.authIssuer,
      resourceServerUrl: mcpResourceUrl(settings),
      scopesSupported: [...options.scopesSupported],
      resourceName: settings.resourceName,
    }),
  )

  app.get('/.well-known/oauth-protected-resource', (c) =>
    c.redirect(protectedResourceMetadataUrl(settings), 302),
  )

  return app
}

async function auth0AuthorizationServerMetadata(
  settings: Settings,
  options: DiscoveryOptions,
): Promise<Auth0AuthorizationServerMetadata> {
  const oidc = await (options.fetchOidc ?? fetchOidcMetadata)(settings.auth0OpenidConfigurationUrl)

  return {
    issuer: stringField(oidc, 'issuer'),
    authorization_endpoint: stringField(oidc, 'authorization_endpoint'),
    token_endpoint: stringField(oidc, 'token_endpoint'),
    registration_endpoint: optionalStringField(oidc, 'registration_endpoint'),
    revocation_endpoint: optionalStringField(oidc, 'revocation_endpoint'),
    jwks_uri: stringField(oidc, 'jwks_uri'),
    response_types_supported: ['code'],
    code_challenge_methods_supported: ['S256'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    scopes_supported: [...options.scopesSupported],
    token_endpoint_auth_methods_supported: stringArrayField(
      oidc,
      'token_endpoint_auth_methods_supported',
    ) ?? ['client_secret_post', 'none'],
  }
}

async function fetchOidcMetadata(url: string): Promise<OidcMetadata> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`auth0_metadata_fetch_failed:${response.status}`)
  }
  return (await response.json()) as OidcMetadata
}

function stringField(source: OidcMetadata, key: string): string {
  const value = source[key]
  if (typeof value !== 'string') {
    throw new Error(`auth0_metadata_missing:${key}`)
  }
  return value
}

function optionalStringField(source: OidcMetadata, key: string): string | undefined {
  const value = source[key]
  return typeof value === 'string' ? value : undefined
}

function stringArrayField(source: OidcMetadata, key: string): string[] | undefined {
  const value = source[key]
  return Array.isArray(value) ? value.map(String) : undefined
}
