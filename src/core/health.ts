import { Hono } from 'hono'
import type { Settings } from './config/settings.js'

export interface HealthInfo {
  service: string
  version: string
  environment: string
  status: 'ok'
}

export interface ReadyInfo extends HealthInfo {
  ready: boolean
  uptime_s: number
  reason?: string
}

export type ReadinessCheck = () => void | Promise<void>

const START = Date.now()

export function healthInfo(settings: Settings): HealthInfo {
  return {
    service: settings.serviceName,
    version: settings.version,
    environment: settings.environment,
    status: 'ok',
  }
}

export function uptimeSeconds(now: number = Date.now()): number {
  return Math.max(0, Math.round((now - START) / 1000))
}

export async function readinessInfo(
  settings: Settings,
  ready?: ReadinessCheck,
): Promise<ReadyInfo> {
  const base = { ...healthInfo(settings), uptime_s: uptimeSeconds() }

  try {
    await ready?.()
    return { ...base, ready: true }
  } catch (error) {
    return { ...base, ready: false, reason: readinessReason(error) }
  }
}

export function healthRoutes(settings: Settings, ready?: ReadinessCheck): Hono {
  const app = new Hono()

  app.get('/health', (c) => c.json({ ...healthInfo(settings), uptime_s: uptimeSeconds() }))
  app.get('/ready', async (c) => {
    const info = await readinessInfo(settings, ready)
    return c.json(info, info.ready ? 200 : 503)
  })

  return app
}

function readinessReason(error: unknown): string {
  if (error instanceof Error) {
    return error.message.slice(0, 200)
  }
  return String(error).slice(0, 200)
}
