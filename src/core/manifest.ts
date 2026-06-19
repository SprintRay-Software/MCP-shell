import type { CapabilityRegistry } from './capabilityRegistry.js'
import type { GovernedAdapter, ScopeRequirement } from './types.js'

export function launchedScopes(adapterOrRegistry: GovernedAdapter | CapabilityRegistry): string[] {
  if ('scopes' in adapterOrRegistry) {
    return [...adapterOrRegistry.scopes]
  }

  return [
    ...new Set([
      ...adapterOrRegistry.tools.flatMap((capability) =>
        scopesFromRequirement(capability.requiredScopes),
      ),
      ...adapterOrRegistry.resources.flatMap((capability) =>
        scopesFromRequirement(capability.requiredScopes),
      ),
      ...(adapterOrRegistry.resourceTemplates ?? []).flatMap((capability) =>
        scopesFromRequirement(capability.requiredScopes),
      ),
      ...adapterOrRegistry.prompts.flatMap((capability) =>
        scopesFromRequirement(capability.requiredScopes),
      ),
    ]),
  ].sort()
}

export function scopesFromRequirement(requirement: ScopeRequirement): string[] {
  return [...new Set([...(requirement.allOf ?? []), ...(requirement.anyOf ?? [])])].sort()
}
