import type { CapabilityKind, GovernedPrincipal, ScopeRequirement } from './types.js'

export type AuditDecision = 'allow' | 'deny' | 'error'

export interface AuditEventInput {
  kind: CapabilityKind
  capability: string
  principal: GovernedPrincipal | null
  requiredScopes: ScopeRequirement
  decision: AuditDecision
  requestId: string
  latencyMs: number
  args?: unknown
  error?: unknown
}

export interface AuditRecord {
  event: 'mcp_capability_access'
  timestamp: string
  kind: CapabilityKind
  capability: string
  subject: string | null
  clientId?: string
  requiredScopes: string[]
  decision: AuditDecision
  requestId: string
  latencyMs: number
  args?: unknown
  error?: string
}

export function auditEvent(input: AuditEventInput): void {
  try {
    process.stdout.write(`${JSON.stringify(auditRecord(input))}\n`)
  } catch {
    // audit must never affect request handling
  }
}

export function auditRecord(input: AuditEventInput, now = new Date()): AuditRecord {
  const record: AuditRecord = {
    event: 'mcp_capability_access',
    timestamp: now.toISOString(),
    kind: input.kind,
    capability: input.capability,
    subject: input.principal?.subject ?? null,
    requiredScopes: sortedRequirementScopes(input.requiredScopes),
    decision: input.decision,
    requestId: input.requestId,
    latencyMs: input.latencyMs,
  }

  if (input.principal?.clientId !== undefined) {
    record.clientId = input.principal.clientId
  }

  if (input.args !== undefined) {
    record.args = redactValue(input.args)
  }

  const message = errorMessage(input.error)
  if (message !== undefined) {
    record.error = message
  }

  return record
}

export function redactValue(value: unknown): unknown {
  return redact(value, 0, new WeakSet<object>())
}

function redact(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (depth > 6) {
    return '[Truncated]'
  }

  if (value === null || typeof value === 'string' || typeof value === 'number') {
    return value
  }

  if (typeof value === 'boolean') {
    return value
  }

  if (typeof value === 'bigint') {
    return value.toString()
  }

  if (typeof value === 'undefined') {
    return null
  }

  if (typeof value === 'symbol' || typeof value === 'function') {
    return String(value)
  }

  if (seen.has(value)) {
    return '[Circular]'
  }
  seen.add(value)

  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1, seen))
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      isSensitiveKey(key) ? '[Redacted]' : redact(item, depth + 1, seen),
    ]),
  )
}

function errorMessage(error: unknown): string | undefined {
  if (error === undefined) {
    return undefined
  }

  if (error instanceof Error) {
    return error.message.slice(0, 500)
  }

  if (typeof error === 'string') {
    return error.slice(0, 500)
  }

  return safeStringify(error).slice(0, 500)
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(redactValue(value))
  } catch {
    return String(value)
  }
}

function sortedRequirementScopes(requirement: ScopeRequirement): string[] {
  return [...new Set([...(requirement.allOf ?? []), ...(requirement.anyOf ?? [])])].sort()
}

function isSensitiveKey(key: string): boolean {
  return /authorization|cookie|token|secret|password|api_?key/i.test(key)
}
