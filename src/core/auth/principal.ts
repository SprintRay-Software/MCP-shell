import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import type { GovernedPrincipal } from '../types.js'

export function principalFromAuthInfo(
  authInfo: AuthInfo | null | undefined,
): GovernedPrincipal | null {
  if (!authInfo) {
    return null
  }

  const claims = authInfo.extra?.claims
  const subject =
    isClaimsRecord(claims) && typeof claims.sub === 'string' ? claims.sub : authInfo.clientId

  return {
    subject,
    clientId: authInfo.clientId || undefined,
    scopes: new Set(authInfo.scopes),
  }
}

function isClaimsRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object')
}
