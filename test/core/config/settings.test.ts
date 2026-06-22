import { describe, expect, test } from 'vitest'
import { loadSettings } from '../../../src/core/config/settings.js'

describe('settings loader', () => {
  test('loads neutral defaults when auth is disabled', () => {
    expect(loadSettings({ MCP_SHELL_REQUIRE_AUTH: 'false' })).toEqual({
      serviceName: 'mcp-shell',
      resourceName: 'mcp-shell',
      environment: 'local',
      version: '0.1.0',
      publicBaseUrl: 'http://localhost:8000',
      mcpPath: '/mcp',
      authIssuer: 'https://example.auth0.com/',
      authAudience: 'https://mcp-shell.local',
      jwksUrl: 'https://example.auth0.com/.well-known/jwks.json',
      auth0OpenidConfigurationUrl: 'https://example.auth0.com/.well-known/openid-configuration',
      requireAuth: false,
      allowExampleAdapter: false,
      strictAcceptHeader: false,
      bindHost: '0.0.0.0',
      port: 8000,
    })
  })

  test('requires issuer and audience when auth is enabled', () => {
    expect(() => loadSettings({})).toThrow(
      'missing_required_auth_config:MCP_SHELL_AUTH_ISSUER (required when MCP_SHELL_REQUIRE_AUTH=true)',
    )
    expect(() =>
      loadSettings({
        MCP_SHELL_AUTH_ISSUER: 'https://issuer.example.com/',
      }),
    ).toThrow(
      'missing_required_auth_config:MCP_SHELL_AUTH_AUDIENCE (required when MCP_SHELL_REQUIRE_AUTH=true)',
    )
  })

  test('loads auth-required config when issuer and audience are present', () => {
    const settings = loadSettings({
      MCP_SHELL_AUTH_ISSUER: 'https://issuer.example.com/',
      MCP_SHELL_AUTH_AUDIENCE: 'https://api.example.com/mcp',
    })

    expect(settings).toMatchObject({
      authIssuer: 'https://issuer.example.com/',
      authAudience: 'https://api.example.com/mcp',
      requireAuth: true,
    })
    expect(settings.jwksUrl).toBe('https://issuer.example.com/.well-known/jwks.json')
    expect(settings.auth0OpenidConfigurationUrl).toBe(
      'https://issuer.example.com/.well-known/openid-configuration',
    )
  })

  test('reads shell env names and generic process fallbacks only', () => {
    const settings = loadSettings({
      MCP_SHELL_SERVICE_NAME: 'custom-shell',
      MCP_SHELL_RESOURCE_NAME: 'custom-resource',
      MCP_SHELL_ENVIRONMENT: 'dev',
      MCP_SHELL_VERSION: '1.2.3',
      MCP_SHELL_AUTH_AUDIENCE: 'https://audience.example',
      MCP_SHELL_REQUIRE_AUTH: 'false',
      MCP_SHELL_ALLOW_EXAMPLE_ADAPTER: 'true',
      MCP_SHELL_STRICT_ACCEPT_HEADER: 'true',
      MCP_SHELL_BIND_HOST: '127.0.0.1',
      MCP_SHELL_PORT: '9000',
      OTHER_SERVICE_NAME: 'ignored-service',
      HOST: '0.0.0.0',
      PORT: '8001',
      ENV: 'staging',
    })

    expect(settings).toMatchObject({
      serviceName: 'custom-shell',
      resourceName: 'custom-resource',
      environment: 'dev',
      version: '1.2.3',
      authAudience: 'https://audience.example',
      requireAuth: false,
      allowExampleAdapter: true,
      strictAcceptHeader: true,
      bindHost: '127.0.0.1',
      port: 9000,
    })
  })

  test('uses generic fallbacks when shell env names are absent', () => {
    expect(
      loadSettings({
        ENV: 'test',
        HOST: '127.0.0.1',
        PORT: '7777',
        MCP_SHELL_REQUIRE_AUTH: 'false',
      }),
    ).toMatchObject({
      environment: 'test',
      bindHost: '127.0.0.1',
      port: 7777,
    })
  })

  test('normalizes base url, issuer, and mcp path', () => {
    const settings = loadSettings({
      MCP_SHELL_PUBLIC_BASE_URL: ' https://shell.example.com/// ',
      MCP_SHELL_AUTH_ISSUER: 'https://issuer.example.com///',
      MCP_SHELL_AUTH_AUDIENCE: 'https://api.example.com/mcp',
      MCP_SHELL_MCP_PATH: 'mcp///',
    })

    expect(settings.publicBaseUrl).toBe('https://shell.example.com')
    expect(settings.authIssuer).toBe('https://issuer.example.com/')
    expect(settings.mcpPath).toBe('/mcp')
    expect(settings.jwksUrl).toBe('https://issuer.example.com/.well-known/jwks.json')
    expect(settings.auth0OpenidConfigurationUrl).toBe(
      'https://issuer.example.com/.well-known/openid-configuration',
    )
  })

  test('allows explicit jwks and openid configuration urls', () => {
    const settings = loadSettings({
      MCP_SHELL_JWKS_URL: 'https://keys.example.com/jwks.json',
      MCP_SHELL_AUTH0_OPENID_CONFIGURATION_URL: 'https://issuer.example.com/configuration',
      MCP_SHELL_REQUIRE_AUTH: 'false',
    })

    expect(settings.jwksUrl).toBe('https://keys.example.com/jwks.json')
    expect(settings.auth0OpenidConfigurationUrl).toBe('https://issuer.example.com/configuration')
  })
})
