import { describe, expect, test } from 'vitest'
import { healthInfo, healthRoutes, readinessInfo, uptimeSeconds } from '../../src/core/health.js'
import { loadSettings } from '../../src/core/config/settings.js'

const settings = loadSettings({
  MCP_SHELL_SERVICE_NAME: 'example-shell',
  MCP_SHELL_VERSION: '1.2.3',
  MCP_SHELL_ENVIRONMENT: 'test',
  MCP_SHELL_REQUIRE_AUTH: 'false',
})

describe('health routes', () => {
  test('reports configured service status', () => {
    expect(healthInfo(settings)).toEqual({
      service: 'example-shell',
      version: '1.2.3',
      environment: 'test',
      status: 'ok',
    })
    expect(uptimeSeconds()).toBeGreaterThanOrEqual(0)
  })

  test('/health is dependency-free and does not call readiness', async () => {
    let called = 0
    const app = healthRoutes(settings, () => {
      called += 1
    })
    const res = await app.request('/health')

    expect(res.status).toBe(200)
    const body = (await res.json()) as { status: string; uptime_s: number }
    expect(body.status).toBe('ok')
    expect(body.uptime_s).toBeGreaterThanOrEqual(0)
    expect(called).toBe(0)
  })

  test('/ready reports ready when no check is supplied or the check resolves', async () => {
    const noHook = healthRoutes(settings)
    const withHook = healthRoutes(settings, async () => undefined)

    expect((await noHook.request('/ready')).status).toBe(200)
    expect((await withHook.request('/ready')).status).toBe(200)
    await expect(readinessInfo(settings)).resolves.toMatchObject({ ready: true })
  })

  test('/ready returns 503 with bounded reason when readiness rejects', async () => {
    const app = healthRoutes(settings, () => {
      throw new Error('not ready '.repeat(40))
    })
    const res = await app.request('/ready')
    const body = (await res.json()) as { ready: boolean; reason: string }

    expect(res.status).toBe(503)
    expect(body.ready).toBe(false)
    expect(body.reason.length).toBeLessThanOrEqual(200)
  })
})
