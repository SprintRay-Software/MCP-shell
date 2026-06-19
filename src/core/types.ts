import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import type { Variables } from '@modelcontextprotocol/sdk/shared/uriTemplate.js'
import type {
  AnySchema,
  SchemaOutput,
  ShapeOutput,
  ZodRawShapeCompat,
} from '@modelcontextprotocol/sdk/server/zod-compat.js'
import type {
  CallToolResult,
  GetPromptResult,
  PromptArgument,
  ReadResourceResult,
  Resource,
  ToolAnnotations,
} from '@modelcontextprotocol/sdk/types.js'

export type CapabilityKind = 'tool' | 'resource' | 'resourceTemplate' | 'prompt'

export interface ScopeRequirement {
  anyOf?: readonly string[]
  allOf?: readonly string[]
}

export interface GovernedPrincipal {
  subject: string
  clientId?: string
  scopes: ReadonlySet<string>
}

export interface GovernedAdapterContext {
  principal: GovernedPrincipal | null
  authInfo?: AuthInfo
  requestId: string
  signal: AbortSignal
}

export type Awaitable<T> = T | Promise<T>

export type ToolHandlerArgs<InputArgs> = InputArgs extends ZodRawShapeCompat
  ? ShapeOutput<InputArgs>
  : InputArgs extends AnySchema
    ? SchemaOutput<InputArgs>
    : undefined

export type GovernedToolHandler<InputArgs = undefined> = (
  args: ToolHandlerArgs<InputArgs>,
  ctx: GovernedAdapterContext,
) => Awaitable<unknown | CallToolResult>

export interface ToolCapability<
  InputArgs extends undefined | ZodRawShapeCompat | AnySchema = undefined,
  OutputArgs extends undefined | ZodRawShapeCompat | AnySchema = undefined,
> {
  kind?: 'tool'
  name: string
  title?: string
  description?: string
  requiredScopes: ScopeRequirement
  inputSchema?: InputArgs
  outputSchema?: OutputArgs
  annotations?: ToolAnnotations
  _meta?: Record<string, unknown>
  handler: GovernedToolHandler<InputArgs>
}

export type AnyToolCapability = ToolCapability<
  undefined | ZodRawShapeCompat | AnySchema,
  undefined | ZodRawShapeCompat | AnySchema
>

export interface ResourceCapability {
  kind?: 'resource'
  name: string
  uri: string
  title?: string
  description?: string
  mimeType?: string
  size?: number
  requiredScopes: ScopeRequirement
  read: (uri: URL, ctx: GovernedAdapterContext) => Awaitable<ReadResourceResult>
}

export interface ResourceTemplateCapability {
  kind?: 'resourceTemplate'
  name: string
  uriTemplate: string
  title?: string
  description?: string
  mimeType?: string
  requiredScopes: ScopeRequirement
  list?: (ctx: GovernedAdapterContext) => Awaitable<{ resources: Resource[] }>
  read: (
    uri: URL,
    variables: Variables,
    ctx: GovernedAdapterContext,
  ) => Awaitable<ReadResourceResult>
}

export interface PromptCapability<Args extends undefined | ZodRawShapeCompat = undefined> {
  kind?: 'prompt'
  name: string
  title?: string
  description?: string
  requiredScopes: ScopeRequirement
  arguments?: PromptArgument[]
  argsSchema?: Args
  get: (
    args: Args extends ZodRawShapeCompat ? ShapeOutput<Args> : undefined,
    ctx: GovernedAdapterContext,
  ) => Awaitable<GetPromptResult>
}

export type AnyPromptCapability = PromptCapability<undefined | ZodRawShapeCompat>

export interface GovernedAdapter {
  id: string
  namespace: string
  version: string
  declaredScopes: readonly string[]
  scopePrefix?: string
  instructions?: string
  tools: readonly AnyToolCapability[]
  resources: readonly ResourceCapability[]
  resourceTemplates?: readonly ResourceTemplateCapability[]
  prompts: readonly AnyPromptCapability[]
  ready?: () => Awaitable<void>
}

export type GovernedCapability =
  | AnyToolCapability
  | ResourceCapability
  | ResourceTemplateCapability
  | AnyPromptCapability
