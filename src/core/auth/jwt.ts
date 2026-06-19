import { bearerAuth } from '@hono/mcp'
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import type { Context, MiddlewareHandler } from 'hono'
import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose'
import type { Settings } from '../config/settings.js'
import type { GovernedPrincipal } from '../types.js'
import { mcpBearerChallenge } from './discovery.js'
import { principalFromAuthInfo } from './principal.js'

export type JwtVerifier = JWTVerifyGetKey

export interface AuthVariables {
  auth: AuthInfo
  principal: GovernedPrincipal | null
}

export type AuthEnv = {
  Variables: AuthVariables
}

const jwksByUrl = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

export async function verifyAuth0AccessToken(
  token: string,
  settings: Settings,
  verifier: JwtVerifier = jwks(settings),
): Promise<AuthInfo> {
  const { payload } = await jwtVerify<Auth0Claims>(token, verifier, {
    issuer: settings.authIssuer,
    audience: settings.authAudience,
    algorithms: ['RS256'],
  })
  const scopes = scopesFromClaims(payload)

  return {
    token,
    clientId: clientIdFromClaims(payload),
    scopes,
    expiresAt: typeof payload.exp === 'number' ? payload.exp : undefined,
    extra: { claims: payload, resource: settings.authAudience },
  }
}

export function authMiddleware(
  settings: Settings,
  verifier?: JwtVerifier,
): MiddlewareHandler<AuthEnv> {
  const challenge = mcpBearerChallenge(settings)
  return bearerAuth({
    verifyToken: async (token, c) => {
      try {
        const authInfo = await verifyAuth0AccessToken(token, settings, verifier)
        const authContext = c as Context<AuthEnv>
        authContext.set('auth', authInfo)
        authContext.set('principal', principalFromAuthInfo(authInfo))
        return true
      } catch {
        return false
      }
    },
    noAuthenticationHeader: { wwwAuthenticateHeader: challenge, message: 'Unauthorized' },
    invalidAuthenticationHeader: {
      wwwAuthenticateHeader: challenge,
      message: 'Unauthorized',
    },
    invalidToken: { wwwAuthenticateHeader: challenge, message: 'Unauthorized' },
  }) as MiddlewareHandler<AuthEnv>
}

function jwks(settings: Settings): JwtVerifier {
  const current = jwksByUrl.get(settings.jwksUrl)
  if (current) {
    return current
  }

  const next = createRemoteJWKSet(new URL(settings.jwksUrl))
  jwksByUrl.set(settings.jwksUrl, next)
  return next
}

type Auth0Claims = JWTPayload & {
  azp?: unknown
  client_id?: unknown
  permissions?: unknown
  scope?: unknown
}

function scopesFromClaims(payload: Auth0Claims): string[] {
  const permissions = Array.isArray(payload.permissions)
    ? payload.permissions.map(String)
    : typeof payload.permissions === 'string'
      ? [payload.permissions]
      : []
  const scope = typeof payload.scope === 'string' ? payload.scope.split(/\s+/).filter(Boolean) : []
  return [...new Set([...permissions, ...scope])].sort()
}

function clientIdFromClaims(payload: Auth0Claims): string {
  if (typeof payload.azp === 'string') {
    return payload.azp
  }
  if (typeof payload.client_id === 'string') {
    return payload.client_id
  }
  return typeof payload.sub === 'string' ? payload.sub : ''
}
