import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import {
  getParseErrorMessage,
  normalizeObjectSchema,
  safeParseAsync,
  type AnySchema,
} from '@modelcontextprotocol/sdk/server/zod-compat.js'
import {
  CallToolRequestSchema,
  ErrorCode,
  McpError,
  type CallToolResult,
} from '@modelcontextprotocol/sdk/types.js'
import { auditEvent } from '../audit.js'
import { evaluateScopes } from '../authorization.js'
import {
  contextFromExtra,
  scopesFromContext,
  type GovernedRequestExtra,
} from '../requestContext.js'
import { errorResult, toToolResult } from '../toolResult.js'
import type { CapabilityRegistry } from '../capabilityRegistry.js'
import type { AnyToolCapability } from '../types.js'

export function installToolHandler(mcp: McpServer, registry: CapabilityRegistry): void {
  mcp.server.registerCapabilities({ tools: { listChanged: true } })
  mcp.server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const capability = registry.tools.get(request.params.name)
    if (!capability) {
      throw new McpError(ErrorCode.InvalidParams, `Tool ${request.params.name} not found`)
    }

    return runTool(capability, request.params.arguments, registry, extra)
  })
}

async function runTool(
  capability: AnyToolCapability,
  rawArgs: unknown,
  registry: CapabilityRegistry,
  extra: GovernedRequestExtra,
): Promise<CallToolResult> {
  const ctx = contextFromExtra(registry.adapter, extra)
  const started = Date.now()
  const decision = evaluateScopes(scopesFromContext(ctx), capability.requiredScopes)

  if (!decision.allowed) {
    auditEvent({
      kind: 'tool',
      capability: capability.name,
      principal: ctx.principal,
      requiredScopes: capability.requiredScopes,
      decision: 'deny',
      requestId: ctx.requestId,
      latencyMs: Date.now() - started,
      args: rawArgs,
      error: decision.reason,
    })
    return errorResult('forbidden', 'Forbidden')
  }

  try {
    const args = await parseToolArgs(capability, rawArgs)
    const result = await capability.handler(args as never, ctx)
    auditEvent({
      kind: 'tool',
      capability: capability.name,
      principal: ctx.principal,
      requiredScopes: capability.requiredScopes,
      decision: 'allow',
      requestId: ctx.requestId,
      latencyMs: Date.now() - started,
    })
    return toToolResult(result)
  } catch (error) {
    auditEvent({
      kind: 'tool',
      capability: capability.name,
      principal: ctx.principal,
      requiredScopes: capability.requiredScopes,
      decision: 'error',
      requestId: ctx.requestId,
      latencyMs: Date.now() - started,
      args: rawArgs,
      error,
    })
    return errorResult(
      error instanceof McpError ? 'invalid_params' : 'tool_error',
      errorMessage(error),
    )
  }
}

async function parseToolArgs(capability: AnyToolCapability, rawArgs: unknown): Promise<unknown> {
  if (!capability.inputSchema) {
    return undefined
  }

  const objectSchema = normalizeObjectSchema(capability.inputSchema)
  const result = await safeParseAsync(
    objectSchema ?? (capability.inputSchema as AnySchema),
    rawArgs,
  )
  if (!result.success) {
    const error = 'error' in result ? result.error : 'Unknown error'
    throw new McpError(
      ErrorCode.InvalidParams,
      `Invalid arguments for tool ${capability.name}: ${getParseErrorMessage(error)}`,
    )
  }

  return result.data
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
