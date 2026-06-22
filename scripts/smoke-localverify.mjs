// Operator-run local verification harness. This starts localhost HTTP servers and shells out
// to scripts/smoke.sh, so it is intentionally not part of sandbox CI.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from '@hono/node-server'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { exampleAdapter } from '../src/adapters/example/index.js'
import { createApp } from '../src/app.js'
import { loadSettings } from '../src/core/config/settings.js'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const projectRoot = resolve(scriptDir, '..')
const keyId = 'localverify-key'

const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true })
const publicJwk = await exportJWK(publicKey)
publicJwk.kid = keyId
publicJwk.alg = 'RS256'
publicJwk.use = 'sig'
const jwks = { keys: [publicJwk] }
const verifier = createLocalJWKSet(jwks)
const jwksServer = await startJwksServer(jwks)

try {
  await runScenario({
    label: 'example',
    adapter: exampleAdapter,
    scopes: ['example:read', 'example:admin'],
    audience: 'https://localverify.example/mcp',
    jwksServer,
  })
  await runScenario({
    label: 'demo',
    adapter: demoAdapter(),
    scopes: ['demo:read', 'demo:admin'],
    audience: 'https://localverify.demo/mcp',
    jwksServer,
  })
  console.log('LOCALVERIFY PASSED')
} finally {
  await closeServer(jwksServer.server)
}

async function runScenario({ label, adapter, scopes, audience, jwksServer }) {
  const port = await reservePort()
  const baseUrl = `http://127.0.0.1:${port}`
  const settings = loadSettings({
    MCP_SHELL_SERVICE_NAME: `mcp-shell-localverify-${label}`,
    MCP_SHELL_RESOURCE_NAME: `mcp-shell-localverify-${label}`,
    MCP_SHELL_ENVIRONMENT: 'localverify',
    MCP_SHELL_PUBLIC_BASE_URL: baseUrl,
    MCP_SHELL_AUTH_ISSUER: jwksServer.issuer,
    MCP_SHELL_AUTH_AUDIENCE: audience,
    MCP_SHELL_JWKS_URL: jwksServer.jwksUrl,
    MCP_SHELL_REQUIRE_AUTH: 'true',
    MCP_SHELL_BIND_HOST: '127.0.0.1',
    MCP_SHELL_PORT: String(port),
  })
  const app = createApp(settings, { adapter, verifier })
  const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port })

  try {
    await waitForListening(server)
    const token = await signToken({ issuer: settings.authIssuer, audience, scopes })
    console.log(`[${label}] BASE_URL=${baseUrl}`)
    console.log(`[${label}] TOKEN=${token}`)
    await runSmoke({ baseUrl, token })
  } finally {
    if (server.listening) {
      await closeServer(server)
    }
  }
}

function demoAdapter() {
  return {
    id: 'demo',
    namespace: 'demo',
    version: '0.1.0',
    declaredScopes: ['demo:read', 'demo:admin'],
    tools: [
      {
        name: 'demo_echo',
        title: 'Demo Echo',
        description: 'Custom adapter tool with non-example naming.',
        requiredScopes: { allOf: ['demo:read'] },
        handler: () => ({ ok: true, message: 'demo' }),
      },
    ],
    resources: [
      {
        name: 'demo_thing',
        title: 'Demo Thing',
        uri: 'demo://thing',
        description: 'Custom adapter resource with non-example naming.',
        mimeType: 'text/plain',
        requiredScopes: { allOf: ['demo:read'] },
        read: (uri) => ({
          contents: [{ uri: uri.href, mimeType: 'text/plain', text: 'demo thing' }],
        }),
      },
    ],
    resourceTemplates: [],
    prompts: [
      {
        name: 'demo_help',
        title: 'Demo Help',
        description: 'Custom adapter prompt with non-example naming.',
        requiredScopes: { allOf: ['demo:admin'] },
        get: () => ({
          messages: [
            {
              role: 'user',
              content: { type: 'text', text: 'Explain how to call demo_echo.' },
            },
          ],
        }),
      },
    ],
  }
}

async function signToken({ issuer, audience, scopes }) {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({
    permissions: scopes,
    scope: scopes.join(' '),
    azp: 'localverify-client',
  })
    .setProtectedHeader({ alg: 'RS256', kid: keyId })
    .setSubject('auth0|localverify')
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(privateKey)
}

async function runSmoke({ baseUrl, token }) {
  const exitCode = await new Promise((resolvePromise, reject) => {
    const child = spawn('bash', ['scripts/smoke.sh'], {
      cwd: projectRoot,
      env: { ...process.env, BASE_URL: baseUrl, TOKEN: token },
      stdio: 'inherit',
    })
    child.on('error', reject)
    child.on('close', resolvePromise)
  })

  if (exitCode !== 0) {
    throw new Error(`smoke_failed:exit=${exitCode}`)
  }
}

async function startJwksServer(body) {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (url.pathname !== '/.well-known/jwks.json') {
      res.writeHead(404, { 'content-type': 'text/plain' })
      res.end('not found')
      return
    }

    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  })
  await listen(server, 0)
  const { port } = serverAddress(server)
  return {
    server,
    issuer: `http://127.0.0.1:${port}/`,
    jwksUrl: `http://127.0.0.1:${port}/.well-known/jwks.json`,
  }
}

async function reservePort() {
  const server = createServer()
  await listen(server, 0)
  const { port } = serverAddress(server)
  await closeServer(server)
  return port
}

function serverAddress(server) {
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('missing_server_port')
  }
  return address
}

function listen(server, port) {
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject)
      resolvePromise()
    })
  })
}

function waitForListening(server) {
  if (server.listening) {
    return Promise.resolve()
  }
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject)
    server.once('listening', () => {
      server.off('error', reject)
      resolvePromise()
    })
  })
}

function closeServer(server) {
  return new Promise((resolvePromise, reject) => {
    server.close((error) => {
      if (error) {
        reject(error)
        return
      }
      resolvePromise()
    })
  })
}
