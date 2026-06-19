import { StreamableHTTPTransport } from '@hono/mcp'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { createCapabilityRegistry, type CapabilityRegistry } from './capabilityRegistry.js'
import type { Settings } from './config/settings.js'
import { installListHandlers } from './handlers/listHandlers.js'
import { installPromptHandler } from './handlers/promptHandler.js'
import { installResourceHandler } from './handlers/resourceHandler.js'
import { installToolHandler } from './handlers/toolHandler.js'
import type { GovernedAdapter } from './types.js'

export interface GovernedMcpRuntime {
  mcp: McpServer
  transport: StreamableHTTPTransport
  registry: CapabilityRegistry
}

export function createGovernedMcpRuntime(
  adapter: GovernedAdapter,
  settings: Settings,
): GovernedMcpRuntime {
  const registry = createCapabilityRegistry(adapter)
  const mcp = new McpServer(
    { name: settings.serviceName, version: settings.version },
    { instructions: adapter.instructions },
  )

  installListHandlers(mcp, registry)
  installToolHandler(mcp, registry)
  installResourceHandler(mcp, registry)
  installPromptHandler(mcp, registry)

  const transport = new StreamableHTTPTransport({
    strictAcceptHeader: settings.strictAcceptHeader,
  })

  return { mcp, transport, registry }
}
