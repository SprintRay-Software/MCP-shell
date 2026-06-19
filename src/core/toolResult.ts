import type { CallToolResult, TextContent } from '@modelcontextprotocol/sdk/types.js'

export interface ShellToolResult extends CallToolResult {
  content: TextContent[]
}

export function toToolResult(value: unknown): CallToolResult {
  if (isCallToolResult(value)) {
    return value
  }

  return {
    content: [{ type: 'text', text: safeJson(value) }],
  }
}

export function errorResult(code: string, message: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: `${code}: ${message}` }],
  }
}

export function isCallToolResult(value: unknown): value is CallToolResult {
  return (
    typeof value === 'object' &&
    value !== null &&
    'content' in value &&
    Array.isArray((value as { content?: unknown }).content)
  )
}

function safeJson(value: unknown): string {
  try {
    const json = JSON.stringify(value)
    return json ?? String(value)
  } catch {
    return String(value)
  }
}
