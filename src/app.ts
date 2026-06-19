import { Hono } from 'hono'
import { exampleAdapter } from './adapters/example/index.js'
import { discoveryRoutes } from './core/auth/discovery.js'
import { authMiddleware, type AuthEnv, type JwtVerifier } from './core/auth/jwt.js'
import { loadSettings, type Settings } from './core/config/settings.js'
import { healthRoutes } from './core/health.js'
import { launchedScopes } from './core/manifest.js'
import { createGovernedMcpRuntime } from './core/runtime.js'
import type { GovernedAdapter } from './core/types.js'
import type { OidcMetadata } from './core/auth/discovery.js'

export interface AppDeps {
  verifier?: JwtVerifier
  adapter?: GovernedAdapter
  fetchOidc?: (url: string) => Promise<OidcMetadata>
}

export function createApp(
  settings: Settings = loadSettings(process.env),
  deps: AppDeps = {},
): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>()
  const adapter = deps.adapter ?? exampleAdapter
  const runtime = createGovernedMcpRuntime(adapter, settings)

  app.route(
    '/',
    healthRoutes(settings, () => adapter.ready?.()),
  )
  app.route(
    '/',
    discoveryRoutes(settings, {
      fetchOidc: deps.fetchOidc,
      scopesSupported: launchedScopes(runtime.registry),
    }),
  )

  if (settings.requireAuth) {
    app.use(settings.mcpPath, authMiddleware(settings, deps.verifier))
  }

  app.all(settings.mcpPath, async (c) => {
    if (!runtime.mcp.isConnected()) {
      await runtime.mcp.connect(runtime.transport)
    }
    return runtime.transport.handleRequest(c)
  })

  return app
}
