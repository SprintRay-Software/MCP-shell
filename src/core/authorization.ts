import type { ScopeRequirement } from './types.js'

export interface AuthorizationDecision {
  allowed: boolean
  missingAllOf: string[]
  missingAnyOf: string[]
  reason?: string
}

export function satisfiesScopes(
  scopes: ReadonlySet<string>,
  requirement: ScopeRequirement,
): boolean {
  return evaluateScopes(scopes, requirement).allowed
}

export function evaluateScopes(
  scopes: ReadonlySet<string>,
  requirement: ScopeRequirement,
): AuthorizationDecision {
  const allOf = unique(requirement.allOf)
  const anyOf = unique(requirement.anyOf)
  const hasAllOf = requirement.allOf !== undefined
  const hasAnyOf = requirement.anyOf !== undefined

  if (!hasDeclaredRequirement(requirement)) {
    return {
      allowed: false,
      missingAllOf: allOf,
      missingAnyOf: anyOf,
      reason: 'scope_requirement_empty',
    }
  }

  const missingAllOf = hasAllOf ? allOf.filter((scope) => !scopes.has(scope)) : []
  const missingAnyOf = hasAnyOf && !anyOf.some((scope) => scopes.has(scope)) ? anyOf : []
  const allOfAllowed = !hasAllOf || (allOf.length > 0 && missingAllOf.length === 0)
  const anyOfAllowed = !hasAnyOf || (anyOf.length > 0 && missingAnyOf.length === 0)

  if (allOfAllowed && anyOfAllowed) {
    return { allowed: true, missingAllOf: [], missingAnyOf: [] }
  }

  return {
    allowed: false,
    missingAllOf,
    missingAnyOf,
    reason:
      missingAllOf.length > 0 || missingAnyOf.length > 0 ? 'missing_scope' : 'scope_clause_empty',
  }
}

export function explainDenial(scopes: ReadonlySet<string>, requirement: ScopeRequirement): string {
  const decision = evaluateScopes(scopes, requirement)

  if (decision.allowed) {
    return 'allowed'
  }

  const missing = [...decision.missingAllOf, ...decision.missingAnyOf]
  if (missing.length === 0) {
    return decision.reason ?? 'denied'
  }

  return `${decision.reason ?? 'missing_scope'}:${unique(missing).join(',')}`
}

function unique(values: readonly string[] | undefined): string[] {
  return [...new Set(values ?? [])]
}

function hasDeclaredRequirement(requirement: ScopeRequirement): boolean {
  return unique(requirement.allOf).length > 0 || unique(requirement.anyOf).length > 0
}
