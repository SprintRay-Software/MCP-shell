import type { CapabilityKind, GovernedAdapter } from './types.js'

const ID_PATTERN = /^[a-z][a-z0-9-]*$/
const CAPABILITY_PATTERN = /^[a-z][a-z0-9_:-]*$/

export function assertValidAdapterIdentity(adapter: GovernedAdapter): void {
  if (!ID_PATTERN.test(adapter.id)) {
    throw new Error(`invalid_adapter:id:${adapter.id}`)
  }

  if (!ID_PATTERN.test(adapter.namespace)) {
    throw new Error(`invalid_adapter:namespace:${adapter.namespace}`)
  }

  if (adapter.version.trim().length === 0) {
    throw new Error('invalid_adapter:version')
  }
}

export function capabilityNamePrefix(namespace: string): string {
  return `${namespace}_`
}

export function defaultScopePrefix(namespace: string): string {
  return `${namespace}:`
}

export function assertNamespaceOwnedCapabilityName(
  name: string,
  namespace: string,
  kind: CapabilityKind,
): void {
  const prefix = capabilityNamePrefix(namespace)
  if (!CAPABILITY_PATTERN.test(name) || !name.startsWith(prefix)) {
    throw new Error(`invalid_adapter:capability_name:${kind}:${name} (expected prefix "${prefix}")`)
  }
}

export function assertNamespaceOwnedScope(scope: string, adapter: GovernedAdapter): void {
  const prefix = adapter.scopePrefix ?? defaultScopePrefix(adapter.namespace)

  if (!scope.startsWith(prefix)) {
    throw new Error(`invalid_adapter:scope_prefix:${scope} (expected prefix "${prefix}")`)
  }
}
