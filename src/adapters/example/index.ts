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
const calculatorInput = z.object({
  op: z.enum(['add', 'sub', 'mul', 'div']),
  left: z.number(),
  right: z.number(),
})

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

export function createExampleAdapter(store: ExampleStore = createExampleStore()): GovernedAdapter {
  return {
    id: 'example',
    namespace: 'example',
    version: '0.1.0',
    declaredScopes,
    instructions: 'Example governed adapter used to verify shell seams.',
    ready: () => store.ready(),
    tools: [pingTool, calculatorTool],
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
    ],
    prompts: [summaryPrompt, calculatorPrompt],
  }
}

export const exampleAdapter = createExampleAdapter()
