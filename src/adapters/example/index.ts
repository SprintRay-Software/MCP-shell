import { z } from 'zod'
import type { AnyPromptCapability, GovernedAdapter, ToolCapability } from '../../core/types.js'
import { createExampleStore, type ExampleStore } from './store.js'

const declaredScopes = ['example:read', 'example:admin'] as const
const pingInput = z.object({
  echo: z.string().optional(),
})
const summaryArgs = {
  topic: z.string().optional(),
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

export function createExampleAdapter(store: ExampleStore = createExampleStore()): GovernedAdapter {
  return {
    id: 'example',
    namespace: 'example',
    version: '0.1.0',
    declaredScopes,
    instructions: 'Example governed adapter used to verify shell seams.',
    ready: () => store.ready(),
    tools: [pingTool],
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
    ],
    prompts: [summaryPrompt],
  }
}

export const exampleAdapter = createExampleAdapter()
