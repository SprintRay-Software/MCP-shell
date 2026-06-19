import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js'
import type { ServerNotification, ServerRequest } from '@modelcontextprotocol/sdk/types.js'
import { principalFromAuthInfo } from './auth/principal.js'
import { newRequestId } from './requestId.js'
import type { GovernedAdapter, GovernedAdapterContext } from './types.js'

export type GovernedRequestExtra = RequestHandlerExtra<ServerRequest, ServerNotification>

export function contextFromExtra(
  adapter: GovernedAdapter,
  extra: GovernedRequestExtra,
): GovernedAdapterContext {
  void adapter

  return {
    principal: principalFromAuthInfo(extra.authInfo),
    authInfo: extra.authInfo,
    requestId: requestIdFromExtra(extra),
    signal: extra.signal,
  }
}

export function requestIdFromExtra(extra: GovernedRequestExtra): string {
  return headerValue(extra, 'x-request-id') ?? String(extra.requestId ?? newRequestId())
}

export function headerValue(extra: GovernedRequestExtra, name: string): string | undefined {
  const headers = extra.requestInfo?.headers
  if (!headers) {
    return undefined
  }

  const match = Object.entries(headers).find(
    ([key, value]) => key.toLowerCase() === name.toLowerCase() && value !== undefined,
  )
  const value = match?.[1]
  return Array.isArray(value) ? value[0] : value
}

export function scopesFromContext(ctx: GovernedAdapterContext): ReadonlySet<string> {
  return ctx.principal?.scopes ?? new Set<string>()
}
