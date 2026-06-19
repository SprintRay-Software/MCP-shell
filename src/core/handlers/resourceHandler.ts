import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import {
  ErrorCode,
  McpError,
  ReadResourceRequestSchema,
  type ReadResourceResult,
} from '@modelcontextprotocol/sdk/types.js'
import { auditEvent } from '../audit.js'
import { evaluateScopes } from '../authorization.js'
import {
  contextFromExtra,
  scopesFromContext,
  type GovernedRequestExtra,
} from '../requestContext.js'
import type {
  CapabilityRegistry,
  RegisteredResourceTemplateCapability,
} from '../capabilityRegistry.js'
import type { ResourceCapability, ResourceTemplateCapability } from '../types.js'

export function installResourceHandler(mcp: McpServer, registry: CapabilityRegistry): void {
  mcp.server.registerCapabilities({ resources: { listChanged: true } })
  mcp.server.setRequestHandler(ReadResourceRequestSchema, async (request, extra) => {
    const uri = request.params.uri
    const fixed = registry.resourcesByUri.get(uri)
    if (fixed) {
      return readResource(fixed, new URL(uri), registry, extra)
    }

    const matched = matchTemplate(registry, uri)
    if (matched) {
      return readTemplate(matched.capability, new URL(uri), matched.variables, registry, extra)
    }

    throw notFound(uri)
  })
}

async function readResource(
  capability: ResourceCapability,
  uri: URL,
  registry: CapabilityRegistry,
  extra: GovernedRequestExtra,
): Promise<ReadResourceResult> {
  return readWithAudit(capability, registry, extra, () =>
    capability.read(uri, contextFromExtra(registry.adapter, extra)),
  )
}

async function readTemplate(
  capability: ResourceTemplateCapability,
  uri: URL,
  variables: RegisteredResourceTemplateCapability['template'] extends {
    match(uri: string): infer V
  }
    ? NonNullable<V>
    : never,
  registry: CapabilityRegistry,
  extra: GovernedRequestExtra,
): Promise<ReadResourceResult> {
  return readWithAudit(capability, registry, extra, () =>
    capability.read(uri, variables, contextFromExtra(registry.adapter, extra)),
  )
}

async function readWithAudit(
  capability: ResourceCapability | ResourceTemplateCapability,
  registry: CapabilityRegistry,
  extra: GovernedRequestExtra,
  read: () => Promise<ReadResourceResult> | ReadResourceResult,
): Promise<ReadResourceResult> {
  const ctx = contextFromExtra(registry.adapter, extra)
  const started = Date.now()
  const decision = evaluateScopes(scopesFromContext(ctx), capability.requiredScopes)

  if (!decision.allowed) {
    auditEvent({
      kind: capabilityKind(capability),
      capability: capability.name,
      principal: ctx.principal,
      requiredScopes: capability.requiredScopes,
      decision: 'deny',
      requestId: ctx.requestId,
      latencyMs: Date.now() - started,
      args: { uri: 'uri' in capability ? capability.uri : capability.uriTemplate },
      error: decision.reason,
    })
    throw notFound('uri' in capability ? capability.uri : capability.uriTemplate)
  }

  try {
    const result = await read()
    auditEvent({
      kind: capabilityKind(capability),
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
      kind: capabilityKind(capability),
      capability: capability.name,
      principal: ctx.principal,
      requiredScopes: capability.requiredScopes,
      decision: 'error',
      requestId: ctx.requestId,
      latencyMs: Date.now() - started,
      error,
    })
    throw error
  }
}

function matchTemplate(registry: CapabilityRegistry, uri: string) {
  for (const registered of registry.resourceTemplates) {
    const variables = registered.template.match(uri)
    if (variables) {
      return { capability: registered.capability, variables }
    }
  }

  return null
}

function capabilityKind(
  capability: ResourceCapability | ResourceTemplateCapability,
): 'resource' | 'resourceTemplate' {
  return 'uri' in capability ? 'resource' : 'resourceTemplate'
}

function notFound(uri: string): McpError {
  return new McpError(ErrorCode.InvalidParams, `Resource ${uri} not found`)
}
