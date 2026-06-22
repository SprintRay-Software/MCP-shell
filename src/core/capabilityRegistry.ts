import { UriTemplate } from '@modelcontextprotocol/sdk/shared/uriTemplate.js'
import { satisfiesScopes } from './authorization.js'
import {
  assertNamespaceOwnedCapabilityName,
  assertNamespaceOwnedScope,
  assertValidAdapterIdentity,
} from './names.js'
import type {
  AnyPromptCapability,
  AnyToolCapability,
  CapabilityKind,
  GovernedAdapter,
  GovernedCapability,
  GovernedPrincipal,
  ResourceCapability,
  ResourceTemplateCapability,
  ScopeRequirement,
} from './types.js'

export interface CapabilityRegistry {
  adapter: GovernedAdapter
  tools: ReadonlyMap<string, AnyToolCapability>
  resourcesByUri: ReadonlyMap<string, ResourceCapability>
  resourceTemplates: readonly RegisteredResourceTemplateCapability[]
  prompts: ReadonlyMap<string, AnyPromptCapability>
  scopes: readonly string[]
}

export interface RegisteredResourceTemplateCapability {
  capability: ResourceTemplateCapability
  template: UriTemplate
}

export interface VisibleCapabilities {
  tools: AnyToolCapability[]
  resources: ResourceCapability[]
  resourceTemplates: ResourceTemplateCapability[]
  prompts: AnyPromptCapability[]
}

export function validateAdapter(adapter: GovernedAdapter): void {
  createCapabilityRegistry(adapter)
}

export function createCapabilityRegistry(adapter: GovernedAdapter): CapabilityRegistry {
  assertValidAdapterIdentity(adapter)
  assertDeclaredScopes(adapter)

  const tools = namedMap(adapter, adapter.tools, 'tool', 'duplicate_tool', (tool) => tool.handler)
  const prompts = namedMap(
    adapter,
    adapter.prompts,
    'prompt',
    'duplicate_prompt',
    (prompt) => prompt.get,
  )
  const resourcesByUri = resourceMap(adapter)
  const resourceTemplates = templateRegistrations(adapter)
  const scopes = collectScopes(adapter)
  const declaredScopes = new Set(adapter.declaredScopes)

  assertUniqueCapabilityNames(allCapabilities(adapter))
  for (const scope of scopes) {
    assertNamespaceOwnedScope(scope, adapter)
    if (!declaredScopes.has(scope)) throw new Error(`invalid_adapter:undeclared_scope:${scope}`)
  }

  return { adapter, tools, resourcesByUri, resourceTemplates, prompts, scopes }
}

export function visibleCapabilities(
  registry: CapabilityRegistry,
  principal: GovernedPrincipal | null,
): VisibleCapabilities {
  return {
    tools: visible(registry.tools.values(), principal),
    resources: visible(registry.resourcesByUri.values(), principal),
    resourceTemplates: visible(
      registry.resourceTemplates.map((registered) => registered.capability),
      principal,
    ),
    prompts: visible(registry.prompts.values(), principal),
  }
}

export function capabilityScopes(capability: GovernedCapability): readonly string[] {
  return requirementScopes(capability.requiredScopes)
}

export function requirementScopes(requirement: ScopeRequirement): string[] {
  return [...new Set([...(requirement.allOf ?? []), ...(requirement.anyOf ?? [])])].sort()
}

function assertDeclaredScopes(adapter: GovernedAdapter): void {
  const declared = new Set<string>()
  for (const scope of adapter.declaredScopes) {
    assertNamespaceOwnedScope(scope, adapter)
    if (declared.has(scope)) throw new Error(`invalid_adapter:duplicate_declared_scope:${scope}`)
    declared.add(scope)
  }
}

function namedMap<T extends AnyToolCapability | AnyPromptCapability>(
  adapter: GovernedAdapter,
  capabilities: readonly T[],
  kind: Extract<CapabilityKind, 'tool' | 'prompt'>,
  duplicateCode: string,
  handler: (capability: T) => unknown,
): ReadonlyMap<string, T> {
  const map = new Map<string, T>()
  for (const capability of capabilities) {
    assertBaseCapability(adapter, capability, kind)
    assertHandler(handler(capability), kind, capability.name)
    if (map.has(capability.name))
      throw new Error(`invalid_adapter:${duplicateCode}:${capability.name}`)
    map.set(capability.name, capability)
  }
  return map
}

function resourceMap(adapter: GovernedAdapter): ReadonlyMap<string, ResourceCapability> {
  const map = new Map<string, ResourceCapability>()
  for (const resource of adapter.resources) {
    assertBaseCapability(adapter, resource, 'resource')
    assertHandler(resource.read, 'resource', resource.name)
    try {
      new URL(resource.uri)
    } catch (error) {
      throw new Error(`invalid_adapter:resource_uri:${resource.name}:${resource.uri}`, {
        cause: error,
      })
    }
    if (map.has(resource.uri)) {
      throw new Error(`invalid_adapter:duplicate_resource_uri:${resource.uri}`)
    }
    map.set(resource.uri, resource)
  }
  return map
}

function templateRegistrations(adapter: GovernedAdapter): RegisteredResourceTemplateCapability[] {
  return (adapter.resourceTemplates ?? []).map((capability) => {
    assertBaseCapability(adapter, capability, 'resourceTemplate')
    assertHandler(capability.read, 'resourceTemplate', capability.name)
    try {
      return { capability, template: new UriTemplate(capability.uriTemplate) }
    } catch (error) {
      throw new Error(`invalid_adapter:resource_template:${capability.name}`, { cause: error })
    }
  })
}

function assertBaseCapability(
  adapter: GovernedAdapter,
  capability: GovernedCapability,
  kind: CapabilityKind,
): void {
  assertNamespaceOwnedCapabilityName(capability.name, adapter.namespace, kind)
  if (requirementScopes(capability.requiredScopes).length === 0) {
    throw new Error(`invalid_adapter:empty_scope_requirement:${kind}:${capability.name}`)
  }
}

function assertHandler(handler: unknown, kind: CapabilityKind, name: string): void {
  if (typeof handler !== 'function')
    throw new Error(`invalid_adapter:missing_handler:${kind}:${name}`)
}

function assertUniqueCapabilityNames(capabilities: readonly GovernedCapability[]): void {
  const names = new Set<string>()
  for (const capability of capabilities) {
    if (names.has(capability.name))
      throw new Error(`invalid_adapter:duplicate_capability:${capability.name}`)
    names.add(capability.name)
  }
}

function allCapabilities(adapter: GovernedAdapter): GovernedCapability[] {
  return [
    ...adapter.tools,
    ...adapter.resources,
    ...(adapter.resourceTemplates ?? []),
    ...adapter.prompts,
  ]
}

function collectScopes(adapter: GovernedAdapter): string[] {
  return [...new Set(allCapabilities(adapter).flatMap(capabilityScopes))].sort()
}

function visible<T extends GovernedCapability>(
  capabilities: Iterable<T>,
  principal: GovernedPrincipal | null,
): T[] {
  const scopes = principal?.scopes ?? new Set<string>()
  return [...capabilities].filter((capability) =>
    satisfiesScopes(scopes, capability.requiredScopes),
  )
}
