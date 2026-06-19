import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { loadSettings } from './core/config/settings.js'

const settings = loadSettings(process.env)
const app = createApp(settings)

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
