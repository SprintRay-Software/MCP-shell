import { bool, int, optionalString, type EnvSource } from './env.js'

const DEFAULT_SERVICE_NAME = 'mcp-shell'
const DEFAULT_RESOURCE_NAME = 'mcp-shell'
const DEFAULT_ENVIRONMENT = 'local'
const DEFAULT_VERSION = '0.1.0'
const DEFAULT_PUBLIC_BASE_URL = 'http://localhost:8000'
const DEFAULT_MCP_PATH = '/mcp'
const DEFAULT_AUTH_ISSUER = 'https://example.auth0.com/'
const DEFAULT_AUTH_AUDIENCE = 'https://mcp-shell.local'

export interface Settings {
  serviceName: string
  resourceName: string
  environment: string
  version: string
  publicBaseUrl: string
  mcpPath: string
  authIssuer: string
  authAudience: string
  jwksUrl: string
  auth0OpenidConfigurationUrl: string
  requireAuth: boolean
  strictAcceptHeader: boolean
  bindHost: string
  port: number
}

export function loadSettings(env: EnvSource): Settings {
  const authIssuer = normalizeIssuer(
    optionalString(env, 'MCP_SHELL_AUTH_ISSUER', DEFAULT_AUTH_ISSUER) ?? DEFAULT_AUTH_ISSUER,
  )
  const publicBaseUrl = normalizeBaseUrl(
    optionalString(env, 'MCP_SHELL_PUBLIC_BASE_URL', DEFAULT_PUBLIC_BASE_URL) ??
      DEFAULT_PUBLIC_BASE_URL,
  )

  return {
    serviceName:
      optionalString(env, 'MCP_SHELL_SERVICE_NAME', DEFAULT_SERVICE_NAME) ?? DEFAULT_SERVICE_NAME,
    resourceName:
      optionalString(env, 'MCP_SHELL_RESOURCE_NAME', DEFAULT_RESOURCE_NAME) ??
      DEFAULT_RESOURCE_NAME,
    environment:
      optionalString(env, 'MCP_SHELL_ENVIRONMENT', env.ENV ?? DEFAULT_ENVIRONMENT) ??
      DEFAULT_ENVIRONMENT,
    version: optionalString(env, 'MCP_SHELL_VERSION', DEFAULT_VERSION) ?? DEFAULT_VERSION,
    publicBaseUrl,
    mcpPath: normalizePath(
      optionalString(env, 'MCP_SHELL_MCP_PATH', DEFAULT_MCP_PATH) ?? DEFAULT_MCP_PATH,
    ),
    authIssuer,
    authAudience:
      optionalString(env, 'MCP_SHELL_AUTH_AUDIENCE', DEFAULT_AUTH_AUDIENCE) ??
      DEFAULT_AUTH_AUDIENCE,
    jwksUrl: optionalString(env, 'MCP_SHELL_JWKS_URL') ?? `${authIssuer}.well-known/jwks.json`,
    auth0OpenidConfigurationUrl:
      optionalString(env, 'MCP_SHELL_AUTH0_OPENID_CONFIGURATION_URL') ??
      `${authIssuer}.well-known/openid-configuration`,
    requireAuth: bool(env, 'MCP_SHELL_REQUIRE_AUTH', true),
    strictAcceptHeader: bool(env, 'MCP_SHELL_STRICT_ACCEPT_HEADER', false),
    bindHost: optionalString(env, 'MCP_SHELL_BIND_HOST', env.HOST ?? '0.0.0.0') ?? '0.0.0.0',
    port:
      env.MCP_SHELL_PORT !== undefined ? int(env, 'MCP_SHELL_PORT', 8000) : int(env, 'PORT', 8000),
  }
}

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

function normalizeIssuer(value: string): string {
  return `${value.trim().replace(/\/+$/, '')}/`
}

function normalizePath(value: string): string {
  const trimmed = value.trim()
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return withLeadingSlash.length > 1 ? withLeadingSlash.replace(/\/+$/, '') : '/'
}
