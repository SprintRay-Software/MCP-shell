import type { Settings } from './config/settings.js'
import type { GovernedAdapter } from './types.js'

export function assertServableAdapter(adapter: GovernedAdapter, settings: Settings): void {
  if (
    adapter.id === 'example' &&
    settings.environment !== 'local' &&
    !settings.allowExampleAdapter
  ) {
    throw new Error(
      `refusing_to_serve_example_adapter: the bundled example adapter must not run in environment=${settings.environment}. Wire your own adapter in src/adapter.ts, or set MCP_SHELL_ALLOW_EXAMPLE_ADAPTER=true for a deliberate demo.`,
    )
  }
}
