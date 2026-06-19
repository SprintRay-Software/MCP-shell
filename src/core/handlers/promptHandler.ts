import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import {
  getParseErrorMessage,
  normalizeObjectSchema,
  safeParseAsync,
} from '@modelcontextprotocol/sdk/server/zod-compat.js'
import {
  ErrorCode,
  GetPromptRequestSchema,
  McpError,
  type GetPromptResult,
} from '@modelcontextprotocol/sdk/types.js'
import { auditEvent } from '../audit.js'
import { evaluateScopes } from '../authorization.js'
import {
  contextFromExtra,
  scopesFromContext,
  type GovernedRequestExtra,
} from '../requestContext.js'
import type { CapabilityRegistry } from '../capabilityRegistry.js'
import type { AnyPromptCapability } from '../types.js'

export function installPromptHandler(mcp: McpServer, registry: CapabilityRegistry): void {
  mcp.server.registerCapabilities({ prompts: { listChanged: true } })
  mcp.server.setRequestHandler(GetPromptRequestSchema, async (request, extra) => {
    const capability = registry.prompts.get(request.params.name)
    if (!capability) {
      throw notFound(request.params.name)
    }

    return getPrompt(capability, request.params.arguments, registry, extra)
  })
}

async function getPrompt(
  capability: AnyPromptCapability,
  rawArgs: unknown,
  registry: CapabilityRegistry,
  extra: GovernedRequestExtra,
): Promise<GetPromptResult> {
  const ctx = contextFromExtra(registry.adapter, extra)
  const started = Date.now()
  const decision = evaluateScopes(scopesFromContext(ctx), capability.requiredScopes)

  if (!decision.allowed) {
    auditEvent({
      kind: 'prompt',
      capability: capability.name,
      principal: ctx.principal,
      requiredScopes: capability.requiredScopes,
      decision: 'deny',
      requestId: ctx.requestId,
      latencyMs: Date.now() - started,
      args: rawArgs,
      error: decision.reason,
    })
    throw notFound(capability.name)
  }

  try {
    const args = await parsePromptArgs(capability, rawArgs)
    const result = await capability.get(args as never, ctx)
    auditEvent({
      kind: 'prompt',
      capability: capability.name,
      principal: ctx.principal,
      requiredScopes: capability.requiredScopes,
      decision: 'allow',
      requestId: ctx.requestId,
      latencyMs: Date.now() - started,
    })
    return result
  } catch (error) {
    auditEvent({
      kind: 'prompt',
      capability: capability.name,
      principal: ctx.principal,
      requiredScopes: capability.requiredScopes,
      decision: 'error',
      requestId: ctx.requestId,
      latencyMs: Date.now() - started,
      args: rawArgs,
      error,
    })
    throw error
  }
}

async function parsePromptArgs(
  capability: AnyPromptCapability,
  rawArgs: unknown,
): Promise<unknown> {
  if (!capability.argsSchema) {
    return undefined
  }

  const schema = normalizeObjectSchema(capability.argsSchema)
  if (!schema) {
    throw new McpError(ErrorCode.InvalidParams, `Invalid schema for prompt ${capability.name}`)
  }

  const result = await safeParseAsync(schema, rawArgs ?? {})
  if (!result.success) {
    const error = 'error' in result ? result.error : 'Unknown error'
    throw new McpError(
      ErrorCode.InvalidParams,
      `Invalid arguments for prompt ${capability.name}: ${getParseErrorMessage(error)}`,
    )
  }

  return result.data
}

function notFound(name: string): McpError {
  return new McpError(ErrorCode.InvalidParams, `Prompt ${name} not found`)
}
