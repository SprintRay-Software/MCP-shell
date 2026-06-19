import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import {
  normalizeObjectSchema,
  type AnySchema,
  type ZodRawShapeCompat,
} from '@modelcontextprotocol/sdk/server/zod-compat.js'
import { toJsonSchemaCompat } from '@modelcontextprotocol/sdk/server/zod-json-schema-compat.js'
import {
  ErrorCode,
  ListPromptsRequestSchema,
  ListResourceTemplatesRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  McpError,
  type ListPromptsResult,
  type ListResourceTemplatesResult,
  type ListResourcesResult,
  type ListToolsResult,
} from '@modelcontextprotocol/sdk/types.js'
import { contextFromExtra } from '../requestContext.js'
import { visibleCapabilities, type CapabilityRegistry } from '../capabilityRegistry.js'
import type {
  AnyPromptCapability,
  AnyToolCapability,
  ResourceCapability,
  ResourceTemplateCapability,
} from '../types.js'

const EMPTY_OBJECT_SCHEMA = { type: 'object' } as const

export function installListHandlers(mcp: McpServer, registry: CapabilityRegistry): void {
  mcp.server.registerCapabilities({
    tools: { listChanged: true },
    resources: { listChanged: true },
    prompts: { listChanged: true },
  })

  mcp.server.setRequestHandler(ListToolsRequestSchema, (_request, extra) => {
    const ctx = contextFromExtra(registry.adapter, extra)
    return {
      tools: visibleCapabilities(registry, ctx.principal).tools.map(toToolDefinition),
    }
  })

  mcp.server.setRequestHandler(ListResourcesRequestSchema, async (_request, extra) => {
    const ctx = contextFromExtra(registry.adapter, extra)
    const visible = visibleCapabilities(registry, ctx.principal)
    const resources = visible.resources.map(toResourceDefinition)

    for (const template of visible.resourceTemplates) {
      if (!template.list) {
        continue
      }
      try {
        resources.push(...(await template.list(ctx)).resources)
      } catch (error) {
        throw new McpError(
          ErrorCode.InternalError,
          `Resource template ${template.name} list failed`,
          error,
        )
      }
    }

    return { resources }
  })

  mcp.server.setRequestHandler(ListResourceTemplatesRequestSchema, (_request, extra) => {
    const ctx = contextFromExtra(registry.adapter, extra)
    return {
      resourceTemplates: visibleCapabilities(registry, ctx.principal).resourceTemplates.map(
        toResourceTemplateDefinition,
      ),
    }
  })

  mcp.server.setRequestHandler(ListPromptsRequestSchema, (_request, extra) => {
    const ctx = contextFromExtra(registry.adapter, extra)
    return {
      prompts: visibleCapabilities(registry, ctx.principal).prompts.map(toPromptDefinition),
    }
  })
}

export function toToolDefinition(capability: AnyToolCapability): ListToolsResult['tools'][number] {
  const definition: ListToolsResult['tools'][number] = {
    name: capability.name,
    title: capability.title,
    description: capability.description,
    inputSchema: schemaJson(capability.inputSchema, 'input'),
    annotations: capability.annotations,
    _meta: capability._meta,
  }

  if (capability.outputSchema) {
    definition.outputSchema = schemaJson(capability.outputSchema, 'output')
  }

  return definition
}

export function toResourceDefinition(
  capability: ResourceCapability,
): ListResourcesResult['resources'][number] {
  return {
    name: capability.name,
    uri: capability.uri,
    title: capability.title,
    description: capability.description,
    mimeType: capability.mimeType,
    size: capability.size,
  }
}

export function toResourceTemplateDefinition(
  capability: ResourceTemplateCapability,
): ListResourceTemplatesResult['resourceTemplates'][number] {
  return {
    name: capability.name,
    uriTemplate: capability.uriTemplate,
    title: capability.title,
    description: capability.description,
    mimeType: capability.mimeType,
  }
}

export function toPromptDefinition(
  capability: AnyPromptCapability,
): ListPromptsResult['prompts'][number] {
  return {
    name: capability.name,
    title: capability.title,
    description: capability.description,
    arguments: capability.arguments,
  }
}

function schemaJson(
  schema: undefined | ZodRawShapeCompat | AnySchema,
  pipeStrategy: 'input' | 'output',
): ListToolsResult['tools'][number]['inputSchema'] {
  const objectSchema = normalizeObjectSchema(schema)
  return (
    objectSchema
      ? toJsonSchemaCompat(objectSchema, { strictUnions: true, pipeStrategy })
      : EMPTY_OBJECT_SCHEMA
  ) as ListToolsResult['tools'][number]['inputSchema']
}
