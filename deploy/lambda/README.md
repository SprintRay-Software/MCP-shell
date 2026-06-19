# Lambda roadmap

`deploy/lambda/` is Tier 2 and intentionally not buildable in Phase B.

The current app uses one process-wide in-memory `StreamableHTTPTransport` with SSE stream, session,
and event state. Lambda can recycle execution environments, run concurrent instances, and terminate
idle workers, which conflicts with that stateful transport model. Shipping Lambda now would either
break sessions or require hidden stickiness assumptions that the app does not provide.

## Required app changes first

Before a Lambda profile can be built, the app needs one of these transport fixes:

- Stateless transport semantics that do not depend on process-local sessions.
- External session and event storage, such as DynamoDB or Redis-compatible storage.
- Reconnect/resume behavior that survives worker recycle, cold start, and concurrent execution.
- A Lambda-compatible request lifecycle for long-lived or resumable MCP communication.

These are app changes, not deployment-profile changes, and are outside W0.

## Future resource sketch

A future Lambda profile can reuse the same logical input contract from `deploy/README.md`:
`image_ref`, `service_name`, `hostname`, `tls_cert`, `auth0_issuer`, `auth0_audience`,
`auth0_jwks_url`, `public_base_url`, `require_auth`, and `aws_region`.

Likely resources:

- Lambda function or Lambda Web Adapter container.
- API Gateway HTTP API or equivalent custom-domain ingress.
- ACM certificate and DNS records for `hostname`.
- CloudWatch Logs for stdout audit events.
- Optional DynamoDB or Redis-compatible session/event store if the app chooses that design.

Do not add Terraform, SAM, compose, or workflow files under `deploy/lambda/` until the transport
change is designed and implemented.
