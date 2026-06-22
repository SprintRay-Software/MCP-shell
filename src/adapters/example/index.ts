import { z } from 'zod'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { AnyPromptCapability, GovernedAdapter, ToolCapability } from '../../core/types.js'
import { createExampleStore, type ExampleStore } from './store.js'

const declaredScopes = ['example:read', 'example:admin'] as const
export type ExampleFetchJson = (url: string, init?: RequestInit) => Promise<unknown>

export interface ExampleAdapterDeps {
  fetchJson?: ExampleFetchJson
  env?: Record<string, string | undefined>
}

const pingInput = z.object({
  echo: z.string().optional(),
})
const summaryArgs = {
  topic: z.string().optional(),
}
const calculatorInput = z.object({
  op: z.enum(['add', 'sub', 'mul', 'div']),
  left: z.number(),
  right: z.number(),
})
const echoStructuredInput = z.object({
  text: z.string(),
  uppercase: z.boolean().optional(),
})
const echoStructuredOutput = z.object({
  original: z.string(),
  transformed: z.string(),
  length: z.number(),
})
const counterIncrementInput = z.object({
  name: z.string().optional().default('default'),
  by: z.number().optional().default(1),
})
const egressIpInput = z.object({})
const secretWeatherInput = z.object({
  city: z.string(),
})
const adminProbeInput = z.object({
  action: z.literal('preview'),
  token: z.string(),
})

async function defaultFetchJson(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, { method: 'GET', ...init })
  if (!response.ok) {
    throw new Error(`example_fetch_failed:${response.status}`)
  }

  return response.json() as Promise<unknown>
}

function resolveDeps(deps: ExampleAdapterDeps): Required<ExampleAdapterDeps> {
  return {
    fetchJson: deps.fetchJson ?? defaultFetchJson,
    env: deps.env ?? process.env,
  }
}

const pingTool: ToolCapability<typeof pingInput> = {
  name: 'example_ping',
  title: 'Example Ping',
  description: 'Scope-gated liveness tool for the shell seam.',
  requiredScopes: { allOf: ['example:read'] },
  inputSchema: pingInput,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: (args, ctx) => ({
    ok: true,
    echo: args.echo ?? 'pong',
    subject: ctx.principal?.subject ?? null,
    requestId: ctx.requestId,
  }),
}

const echoStructuredTool: ToolCapability<typeof echoStructuredInput, typeof echoStructuredOutput> =
  {
    name: 'example_echo_structured',
    title: 'Example Structured Echo',
    description: 'Returns both text content and structured content.',
    requiredScopes: { allOf: ['example:read'] },
    inputSchema: echoStructuredInput,
    outputSchema: echoStructuredOutput,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    handler: ({ text, uppercase }): CallToolResult => {
      const transformed = uppercase ? text.toUpperCase() : text
      const structuredContent = {
        original: text,
        transformed,
        length: transformed.length,
      }

      return {
        content: [{ type: 'text', text: transformed }],
        structuredContent,
      }
    },
  }

const calculatorTool: ToolCapability<typeof calculatorInput> = {
  name: 'example_calculator',
  title: 'Example Calculator',
  description: 'Performs add, subtract, multiply, or divide on two numbers.',
  requiredScopes: { allOf: ['example:read'] },
  inputSchema: calculatorInput,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: ({ op, left, right }) => {
    if (op === 'div' && right === 0) {
      throw new Error('division_by_zero')
    }

    const result =
      op === 'add'
        ? left + right
        : op === 'sub'
          ? left - right
          : op === 'mul'
            ? left * right
            : left / right

    return { op, left, right, result }
  },
}

const adminProbeTool: ToolCapability<typeof adminProbeInput> = {
  name: 'example_admin_probe',
  title: 'Example Admin Probe',
  description: 'Admin-scoped probe that intentionally omits token-like input from results.',
  requiredScopes: { allOf: ['example:admin'] },
  inputSchema: adminProbeInput,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: ({ action }, ctx) => ({
    ok: true,
    action,
    subject: ctx.principal?.subject ?? null,
  }),
}

const calculatorPrompt: AnyPromptCapability = {
  name: 'example_calculator_prompt',
  title: 'Example Calculator Prompt',
  description: 'Shows how to call the example_calculator tool.',
  requiredScopes: { allOf: ['example:admin'] },
  get: () => ({
    description: 'Example calculator usage prompt.',
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text: 'Use the example_calculator tool to multiply 6 by 7 (op="mul", left=6, right=7), then explain what the result means.',
        },
      },
    ],
  }),
}

const summaryPrompt: AnyPromptCapability = {
  name: 'example_summary',
  title: 'Example Summary',
  description: 'Scope-gated prompt for the shell seam.',
  requiredScopes: { allOf: ['example:admin'] },
  arguments: [
    {
      name: 'topic',
      description: 'Optional topic to summarize.',
      required: false,
    },
  ],
  argsSchema: summaryArgs,
  get: (args, ctx) => ({
    description: 'Example governed prompt.',
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text: `Summarize ${topicFromArgs(args) ?? 'the mcp-shell example adapter'} for ${
            ctx.principal?.subject ?? 'the caller'
          }.`,
        },
      },
    ],
  }),
}

function topicFromArgs(args: unknown): string | undefined {
  if (!args || typeof args !== 'object') {
    return undefined
  }

  const topic = (args as { topic?: unknown }).topic
  return typeof topic === 'string' ? topic : undefined
}

export function createExampleAdapter(
  store: ExampleStore = createExampleStore(),
  deps: ExampleAdapterDeps = {},
): GovernedAdapter {
  const { fetchJson, env } = resolveDeps(deps)

  const counterIncrementTool: ToolCapability<typeof counterIncrementInput> = {
    name: 'example_counter_increment',
    title: 'Example Counter Increment',
    description: 'Increments a named in-memory counter.',
    requiredScopes: { allOf: ['example:read'] },
    inputSchema: counterIncrementInput,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    handler: ({ name, by }) => ({
      name,
      value: store.incrementCounter(name, by),
    }),
  }

  const egressIpTool: ToolCapability<typeof egressIpInput> = {
    name: 'example_egress_ip',
    title: 'Example Egress IP',
    description:
      'Reports the public egress IP this server reaches the internet from (e.g. the ECS task NAT gateway). Offline by default; set EXAMPLE_LIVE_HTTP=true for a real outbound call.',
    requiredScopes: { allOf: ['example:read'] },
    inputSchema: egressIpInput,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    handler: async (_args, ctx) => {
      if (env.EXAMPLE_LIVE_HTTP !== 'true') {
        return {
          source: 'offline',
          ip: '203.0.113.10',
          note: 'Reserved documentation IP. Set EXAMPLE_LIVE_HTTP=true to see the real egress IP.',
        }
      }

      const body = (await fetchJson('https://api.ipify.org?format=json', {
        signal: ctx.signal,
      })) as { ip: string }
      return {
        source: 'live',
        ip: body.ip,
        note: 'Public egress IP as seen by downstream services (the NAT gateway IP in ECS).',
      }
    },
  }

  const secretWeatherTool: ToolCapability<typeof secretWeatherInput> = {
    name: 'example_secret_weather',
    title: 'Example Secret Weather',
    description: 'Uses an API key from the runtime environment when configured.',
    requiredScopes: { allOf: ['example:read'] },
    inputSchema: secretWeatherInput,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    handler: async ({ city }, ctx) => {
      const apiKey = env.DEMO_API_KEY
      if (!apiKey) {
        return { configured: false, source: 'offline', city, weather: null }
      }

      const body = (await fetchJson(
        `https://api.api-ninjas.com/v1/weather?city=${encodeURIComponent(city)}`,
        {
          headers: { 'X-Api-Key': apiKey },
          signal: ctx.signal,
        },
      )) as { temp: number }
      return { configured: true, source: 'live', city, tempC: body.temp }
    },
  }

  return {
    id: 'example',
    namespace: 'example',
    version: '0.1.0',
    declaredScopes,
    instructions: 'Example governed adapter used to verify shell seams.',
    ready: () => store.ready(),
    tools: [
      pingTool,
      calculatorTool,
      echoStructuredTool,
      counterIncrementTool,
      egressIpTool,
      secretWeatherTool,
      adminProbeTool,
    ],
    resources: [
      {
        name: 'example_status',
        title: 'Example Status',
        uri: 'example://status',
        description: 'Scope-gated JSON status resource for the shell seam.',
        mimeType: 'application/json',
        requiredScopes: { allOf: ['example:read'] },
        read: (uri, ctx) => ({
          contents: [
            {
              uri: uri.href,
              mimeType: 'application/json',
              text: JSON.stringify({
                ...store.status(),
                subject: ctx.principal?.subject ?? null,
                requestId: ctx.requestId,
              }),
            },
          ],
        }),
      },
      {
        name: 'example_universe',
        title: 'The Meaning of the Universe',
        uri: 'example://universe',
        description: 'The answer to life, the universe, and everything.',
        mimeType: 'text/plain',
        requiredScopes: { allOf: ['example:read'] },
        read: (uri) => ({
          contents: [
            {
              uri: uri.href,
              mimeType: 'text/plain',
              text: 'the meaning of the universe = 42',
            },
          ],
        }),
      },
    ],
    resourceTemplates: [
      {
        name: 'example_item',
        title: 'Example Item',
        uriTemplate: 'example://items/{id}',
        description: 'Scope-gated item resource template for the shell seam.',
        mimeType: 'application/json',
        requiredScopes: { allOf: ['example:read'] },
        list: async () => ({
          resources: [
            {
              name: 'example_demo_item',
              uri: 'example://items/demo',
              title: 'Example Demo Item',
              mimeType: 'application/json',
            },
          ],
        }),
        read: (uri, variables, ctx) => ({
          contents: [
            {
              uri: uri.href,
              mimeType: 'application/json',
              text: JSON.stringify({
                id: String(variables.id ?? ''),
                subject: ctx.principal?.subject ?? null,
                requestId: ctx.requestId,
              }),
            },
          ],
        }),
      },
      {
        name: 'example_counter',
        title: 'Example Counter',
        uriTemplate: 'example://counters/{name}',
        description: 'Reads a named in-memory counter.',
        mimeType: 'application/json',
        requiredScopes: { allOf: ['example:read'] },
        read: (uri, variables) => {
          const name = String(variables.name ?? '')
          return {
            contents: [
              {
                uri: uri.href,
                mimeType: 'application/json',
                text: JSON.stringify({
                  name,
                  value: store.counter(name),
                }),
              },
            ],
          }
        },
      },
    ],
    prompts: [summaryPrompt, calculatorPrompt],
  }
}

export const exampleAdapter = createExampleAdapter()
