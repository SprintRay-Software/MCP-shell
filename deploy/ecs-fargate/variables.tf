variable "aws_region" {
  description = "AWS region for this ECS Fargate profile."
  type        = string
  default     = "us-west-2"
}

variable "image_ref" {
  description = "Full container image reference including immutable sha256 digest."
  type        = string

  validation {
    condition     = can(regex("@sha256:", var.image_ref))
    error_message = "image_ref must include @sha256:."
  }
}

variable "service_name" {
  description = "Logical service name; mapped to MCP_SHELL_SERVICE_NAME."
  type        = string
  default     = "mcp-shell"
}

variable "hostname" {
  description = "Public custom domain for this instance."
  type        = string
}

variable "origin_hostname" {
  description = "Optional DNS name for the CloudFront HTTPS origin. When set, point this name at the ALB and cover it with tls_cert so CloudFront origin TLS verification succeeds."
  type        = string
  default     = null
}

variable "tls_cert" {
  description = "Regional ACM certificate ARN for the ALB HTTPS listener."
  type        = string

  validation {
    condition     = can(regex("^arn:aws[a-zA-Z-]*:acm:[a-z0-9-]+:[0-9]{12}:certificate/.+", var.tls_cert))
    error_message = "tls_cert must be an ACM certificate ARN."
  }
}

variable "auth0_issuer" {
  description = "Auth0 issuer; mapped to MCP_SHELL_AUTH_ISSUER."
  type        = string
}

variable "auth0_audience" {
  description = "Auth0 audience; mapped to MCP_SHELL_AUTH_AUDIENCE."
  type        = string
}

variable "auth0_jwks_url" {
  description = "Auth0 JWKS URL; mapped to MCP_SHELL_JWKS_URL."
  type        = string
}

variable "public_base_url" {
  description = "External base URL; mapped to MCP_SHELL_PUBLIC_BASE_URL."
  type        = string

  validation {
    condition     = can(regex("^https://", var.public_base_url))
    error_message = "public_base_url must start with https://."
  }
}

variable "require_auth" {
  description = "Whether JWT auth is required; mapped to MCP_SHELL_REQUIRE_AUTH."
  type        = bool
  default     = true
}

variable "runtime_secrets" {
  description = "Map of container env var name => AWS Secrets Manager secret ARN. Injected as ECS secrets (never plaintext). Leave empty for the example adapter."
  type        = map(string)
  default     = {}
}

variable "runtime_secrets_kms_key_arn" {
  description = "Optional customer-managed KMS key ARN that encrypts runtime_secrets."
  type        = string
  default     = null
}

variable "create_vpc" {
  description = "Create a starter VPC instead of using vpc_id and subnet ID inputs."
  type        = bool
  default     = false
}

variable "vpc_id" {
  description = "Existing VPC ID for BYO-VPC mode."
  type        = string
  default     = null
}

variable "public_subnet_ids" {
  description = "Existing public subnet IDs for the ALB in BYO-VPC mode."
  type        = list(string)
  default     = []
}

variable "private_subnet_ids" {
  description = "Existing private subnet IDs for the ECS task in BYO-VPC mode."
  type        = list(string)
  default     = []
}

variable "vpc_cidr" {
  description = "CIDR for the optional starter VPC."
  type        = string
  default     = "10.42.0.0/16"

  validation {
    condition     = can(cidrnetmask(var.vpc_cidr))
    error_message = "vpc_cidr must be a valid CIDR block."
  }
}

variable "task_cpu" {
  description = "Fargate task CPU units."
  type        = number
  default     = 512
}

variable "task_memory" {
  description = "Fargate task memory MiB."
  type        = number
  default     = 1024
}

variable "log_retention_days" {
  description = "CloudWatch log retention in days."
  type        = number
  default     = 30
}

variable "enable_alb_deletion_protection" {
  description = "Prevent accidental ALB deletion until intentionally disabled."
  type        = bool
  default     = false
}

variable "enable_cloudfront_waf" {
  description = "Enable optional CloudFront distribution and CLOUDFRONT-scope WAF."
  type        = bool
  default     = false
}

variable "cloudfront_retain_on_delete" {
  description = "Retain and disable the CloudFront distribution instead of deleting it during destroy."
  type        = bool
  default     = false
}

variable "cloudfront_tls_cert" {
  description = "us-east-1 ACM certificate ARN for CloudFront aliases."
  type        = string
  default     = null

  validation {
    condition = (
      var.cloudfront_tls_cert == null ||
      can(regex("^arn:aws[a-zA-Z-]*:acm:us-east-1:[0-9]{12}:certificate/.+", var.cloudfront_tls_cert))
    )
    error_message = "cloudfront_tls_cert must be a us-east-1 ACM certificate ARN."
  }
}

variable "waf_rate_limit_per_5m" {
  description = "Maximum requests per source IP over five minutes before the WAF rate rule blocks traffic."
  type        = number
  default     = 2000
}

variable "enable_waf_anonymous_ip_list" {
  description = "Enable AWSManagedRulesAnonymousIpList in the CloudFront WAF."
  type        = bool
  default     = false
}

variable "tags" {
  description = "Additional tags applied to created AWS resources."
  type        = map(string)
  default     = {}
}
