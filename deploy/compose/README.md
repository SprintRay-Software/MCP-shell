# Compose Profile

## 1. Profile fit

Use this profile for a VPS, local machine, or smallest-footprint install where Docker Compose runs
one `mcp-shell` container and host-installed Caddy terminates TLS.

This profile does not create cloud infrastructure, DNS records, certificates, or a container image.

## 2. Prereqs

- Docker with the Compose plugin.
- A digest-pinned `image_ref`; see `../IMAGE.md`.
- Caddy installed on the host if you want public HTTPS.
- A hostname you control, plus Auth0 issuer, audience, and JWKS URL for this instance.
- Auth0 tenant setup: see [../AUTH0.md](../AUTH0.md).

## 3. Single-node caveat

Read the shared single-node caveat in `../README.md`. This profile runs exactly one always-on
container. Do not add replicas, sidecars, a proxy container, or scale-to-zero behavior without an app
transport change.

Deploys, host reboots, and container restarts briefly drop in-memory MCP sessions; clients reconnect.

## 4. Native input mapping

The canonical input contract is in `../README.md`. This profile uses the same logical names:

| Input | Compose or host use |
|---|---|
| `image_ref` | Container image for the `mcp-shell` service |
| `service_name` | Passed to the app container as `MCP_SHELL_SERVICE_NAME` |
| `hostname` | Hostname to put in `Caddyfile.example` and DNS |
| `tls_cert` | `caddy-managed`; Caddy owns the certificate on the host |
| `auth0_issuer` | Passed to the app container as `MCP_SHELL_AUTH_ISSUER` |
| `auth0_audience` | Passed to the app container as `MCP_SHELL_AUTH_AUDIENCE` |
| `auth0_jwks_url` | Passed to the app container as `MCP_SHELL_JWKS_URL` |
| `public_base_url` | Passed to the app container as `MCP_SHELL_PUBLIC_BASE_URL` |
| `require_auth` | Passed to the app container as `MCP_SHELL_REQUIRE_AUTH` |
| `aws_region` | Present for contract consistency; unused by compose |

## 5. Artifacts created

- One Compose service named `mcp-shell`.
- One Docker container from `image_ref`.
- A loopback host port binding: `127.0.0.1:8000:8000`.
- Optional host Caddy config that reverse-proxies HTTPS traffic to the loopback port.

No replicas, sidecars, proxy containers, volumes, or cloud resources are created by this profile.

## 6. Apply

Copy the example env file and fill the values:

```sh
cp deploy/compose/.env.example deploy/compose/.env
```

Start the app:

```sh
docker compose --env-file deploy/compose/.env -f deploy/compose/docker-compose.yml up -d
```

For Caddy, copy `Caddyfile.example`, replace `<hostname>` with your `hostname`, install it as the
host Caddyfile, and reload Caddy.

Point DNS `A` and, if available, `AAAA` records for `hostname` at the VPS or host running Caddy.

## 7. Verification

Check readiness on the host:

```sh
curl -fsS http://127.0.0.1:8000/ready
```

If Caddy and DNS are configured, check the public readiness endpoint:

```sh
curl -fsS https://mcp.example.com/ready
```

With `require_auth=true`, an unauthenticated MCP request should be rejected:

```sh
curl -i https://mcp.example.com/mcp
```

Then use an MCP client with a valid bearer token for `auth0_audience` and the scopes your adapter
requires.

## 8. Image override

Set `image_ref` in `.env` to any compatible image, preferably digest-pinned:

```sh
image_ref=123456789012.dkr.ecr.us-west-2.amazonaws.com/mcp-shell@sha256:<digest>
```

Custom-adapter users build and publish their own image, then change only `image_ref`.

## 9. Teardown

Stop and remove the compose container:

```sh
docker compose --env-file deploy/compose/.env -f deploy/compose/docker-compose.yml down
```

Remove the Caddy site block and DNS records separately if you no longer need the public hostname.

## 10. Cost note

Compose itself adds no managed-service cost. Expect one small always-on VPS or host, domain/DNS
costs, and any registry costs for private images.

## 11. Troubleshooting

- `docker compose config` fails: check that `.env` keeps the exact lower-snake input names from
  `../README.md`.
- `/ready` fails locally: inspect container logs with `docker compose -f deploy/compose/docker-compose.yml logs mcp-shell`.
- Public HTTPS fails: verify DNS points to the host, Caddy is running, and `<hostname>` was replaced.
- Auth fails: confirm `auth0_issuer`, `auth0_audience`, and `auth0_jwks_url` belong to the same Auth0 tenant/API.

## 12. Environments

Compose multi-env means separate hosts. This profile binds `127.0.0.1:8000:8000`; do not colocate
dev and prod on one host.

On the dev host:

```sh
cp env.dev.example .env.dev
docker compose --env-file .env.dev -f docker-compose.yml up -d
```

On the prod host:

```sh
cp env.prod.example .env.prod
docker compose --env-file .env.prod -f docker-compose.yml up -d
```
