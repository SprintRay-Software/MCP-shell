# mcp-shell Helm chart

## 1. Profile fit

Use this profile when you already have a Kubernetes cluster and want to run one mcp-shell instance
behind your existing ingress stack. This chart is not an EKS-from-scratch installer.

## 2. Prereqs

- Helm 3.
- A Kubernetes cluster with an ingress controller.
- DNS for `hostname`.
- A TLS input in `tls_cert`: ACM ARN for AWS Load Balancer Controller, or a Kubernetes TLS secret
  name for generic ingress.
- Per-tenant Auth0 issuer, audience, and JWKS URL.
- Auth0 tenant setup: see [../AUTH0.md](../AUTH0.md).

## 3. Single-node caveat

Read the shared caveat in `../README.md#single-node-caveat`. The chart enforces
`replicaCount: 1` and `strategy.type: Recreate` at render time.

## 4. Native input mapping

The canonical input contract lives in `../README.md#uniform-input-contract`. This profile uses the
same logical names as Helm values under `.Values`. `image_ref` becomes the container image,
`hostname` becomes the ingress host, and `tls_cert` is either an ALB certificate ARN or a Kubernetes
TLS secret name.

## 5. Artifacts created

The chart renders a Deployment, ClusterIP Service, optional Ingress, ConfigMap, optional Secret,
optional ServiceAccount, and optional ExternalSecret.

## 6. Install

Start from one example and keep the logical value names unchanged.

```bash
cp deploy/k8s/examples/generic-ingress.values.yaml my-values.yaml
helm lint ./deploy/k8s
helm upgrade --install mcp-shell ./deploy/k8s \
  --namespace mcp-shell \
  --create-namespace \
  -f my-values.yaml \
  --atomic \
  --wait
```

Use `existingSecret.name` for adapter secrets when possible. Inline `secret.stringData` is disabled
by default and intended only for local or temporary use.

## 7. Verify

```bash
kubectl rollout status deployment/mcp-shell -n mcp-shell
curl -fsS https://mcp.example.com/health
curl -fsS https://mcp.example.com/ready
curl -i https://mcp.example.com/mcp
```

The unauthenticated MCP request should be rejected when `require_auth: true`. Then retry with a
valid Auth0 bearer token that has the required MCP scopes for your adapter.

## 8. Image override

Build from source, push to your own registry, and set only `image_ref`. See `../IMAGE.md`.

```yaml
image_ref: 123456789012.dkr.ecr.us-west-2.amazonaws.com/mcp-shell@sha256:<digest>
```

## 9. Teardown

```bash
helm uninstall mcp-shell --namespace mcp-shell
kubectl delete namespace mcp-shell
```

## 10. Cost note

The chart creates no cluster. Cost comes from your existing cluster, ingress controller, load
balancer, DNS, and certificate setup.

## 11. Troubleshooting

- Render fails after changing `replicaCount`: keep exactly one instance until the app transport changes.
- Render fails with `strategy.type=Recreate`: rolling surge would briefly run two instances.
- ALB health checks fail: confirm `/ready`, target type `ip`, and security group rules.
- Long MCP streams disconnect: set ALB idle timeout to 3600 seconds as shown in the EKS example.
- Secrets are missing: prefer `existingSecret.name`, or enable `externalSecret` after installing
  the matching External Secrets Operator CRD version.

## 12. Environments

Dev/prod overlays are optional. Keep single-env installs on one values file; use these only when you
want separate releases and namespaces.

```bash
helm upgrade --install mcp-shell-dev ./deploy/k8s \
  --namespace mcp-shell-dev \
  --create-namespace \
  -f deploy/k8s/environments/values-dev.yaml \
  --atomic \
  --wait
```

```bash
helm upgrade --install mcp-shell-prod ./deploy/k8s \
  --namespace mcp-shell-prod \
  --create-namespace \
  -f deploy/k8s/environments/values-prod.yaml \
  --atomic \
  --wait
```
