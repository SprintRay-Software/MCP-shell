locals {
  raw_name    = lower(var.service_name)
  clean_name  = trim(replace(local.raw_name, "/[^a-z0-9-]/", "-"), "-")
  name_prefix = local.clean_name != "" ? substr(local.clean_name, 0, 32) : "mcp-shell"

  container_name = "mcp-shell"
  container_port = 8000
  health_path    = "/ready"
  alb_origin_id  = "${local.name_prefix}-alb"

  tags = merge(
    {
      Service   = var.service_name
      ManagedBy = "terraform"
      Profile   = "ecs-fargate"
    },
    var.tags,
  )

  app_environment = {
    MCP_SHELL_AUTH_ISSUER     = var.auth0_issuer
    MCP_SHELL_AUTH_AUDIENCE   = var.auth0_audience
    MCP_SHELL_JWKS_URL        = var.auth0_jwks_url
    MCP_SHELL_PUBLIC_BASE_URL = var.public_base_url
    MCP_SHELL_REQUIRE_AUTH    = tostring(var.require_auth)
    MCP_SHELL_SERVICE_NAME    = var.service_name
  }

  app_environment_list = [
    for name, value in local.app_environment : {
      name  = name
      value = value
    }
  ]
}
