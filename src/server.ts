import { serve } from '@hono/node-server'
import { adapter } from './adapter.js'
import { createApp } from './app.js'
import { assertServableAdapter } from './core/index.js'
import { loadSettings } from './core/config/settings.js'

const settings = loadSettings(process.env)
assertServableAdapter(adapter, settings)
const app = createApp(settings, { adapter })

serve({ fetch: app.fetch, hostname: settings.bindHost, port: settings.port })
console.log(
  JSON.stringify({
    event: 'server_start',
    service: settings.serviceName,
    environment: settings.environment,
    version: settings.version,
    hostname: settings.bindHost,
    port: settings.port,
  }),
)
