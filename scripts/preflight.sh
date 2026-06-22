#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage: scripts/preflight.sh [--tfvars PATH]

Read-only preflight gate for deploy/ecs-fargate before terraform apply.

Options:
  --tfvars PATH  Terraform tfvars file to check. Defaults to ./terraform.tfvars.
  -h, --help     Show this help.

Environment:
  MCP_SHELL_TFVARS  Same as --tfvars.
  AWS_REGION        AWS region for ACM certificate lookup. Defaults to aws_region in the tfvars file.
USAGE
}

errors=()
tfvars_file="${MCP_SHELL_TFVARS:-terraform.tfvars}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --tfvars)
      [[ $# -ge 2 ]] || {
        printf 'error: --tfvars requires a value.\n' >&2
        exit 1
      }
      tfvars_file="$2"
      shift 2
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      printf 'error: unknown option: %s\n' "$1" >&2
      exit 1
      ;;
  esac
done

add_error() {
  errors+=("$1")
}

tfvar_value() {
  local name="$1"
  local line pattern

  line="$(grep -E "^[[:space:]]*${name}[[:space:]]*=" "$tfvars_file" | tail -n 1 || true)"
  [[ -n "$line" ]] || return 1

  pattern="^[[:space:]]*${name}[[:space:]]*=[[:space:]]*\"([^\"]+)\""
  [[ "$line" =~ $pattern ]] || return 1

  printf '%s\n' "${BASH_REMATCH[1]}"
}

load_required_tfvar() {
  local name="$1"
  local target="$2"
  local value

  if value="$(tfvar_value "$name")"; then
    printf -v "$target" '%s' "$value"
  else
    add_error "${name} is missing or is not a non-empty quoted string in ${tfvars_file}."
  fi
}

has_space() {
  [[ "$1" =~ [[:space:]] ]]
}

aws_ready=false
if ! command -v aws >/dev/null 2>&1; then
  add_error "aws CLI is required but was not found on PATH."
elif aws sts get-caller-identity >/dev/null 2>&1; then
  aws_ready=true
else
  add_error "AWS session is not active. Run 'aws sso login' and retry."
fi

image_ref=""
hostname=""
tls_cert=""
auth0_issuer=""
auth0_audience=""
auth0_jwks_url=""
public_base_url=""
aws_region="${AWS_REGION:-}"
tls_cert_valid=false

if [[ ! -f "$tfvars_file" ]]; then
  add_error "terraform.tfvars was not found at ${tfvars_file}."
else
  load_required_tfvar image_ref image_ref
  load_required_tfvar hostname hostname
  load_required_tfvar tls_cert tls_cert
  load_required_tfvar auth0_issuer auth0_issuer
  load_required_tfvar auth0_audience auth0_audience
  load_required_tfvar auth0_jwks_url auth0_jwks_url
  load_required_tfvar public_base_url public_base_url

  if [[ -z "$aws_region" ]]; then
    aws_region="$(tfvar_value aws_region || true)"
  fi

  if [[ -n "$image_ref" && "$image_ref" != *@sha256:* ]]; then
    add_error "image_ref must include @sha256:."
  fi

  if [[ -n "$hostname" ]]; then
    if [[ "$hostname" == http://* || "$hostname" == https://* || "$hostname" == */* ]] || has_space "$hostname"; then
      add_error "hostname must be a DNS hostname without a scheme, path, or spaces."
    fi
  fi

  tls_cert_pattern='^arn:aws[a-zA-Z-]*:acm:[a-z0-9-]+:[0-9]{12}:certificate/.+'
  if [[ -n "$tls_cert" ]]; then
    if [[ "$tls_cert" =~ $tls_cert_pattern ]]; then
      tls_cert_valid=true
    else
      add_error "tls_cert must be an ACM certificate ARN matching arn:aws:acm:..."
    fi
  fi

  if [[ -n "$auth0_issuer" ]]; then
    if [[ "$auth0_issuer" != https://* ]] || has_space "$auth0_issuer"; then
      add_error "auth0_issuer must be an https URL without spaces."
    fi
  fi

  if [[ -n "$auth0_audience" ]] && has_space "$auth0_audience"; then
    add_error "auth0_audience must not contain spaces."
  fi

  if [[ -n "$auth0_jwks_url" ]]; then
    if [[ "$auth0_jwks_url" != https://* ]] || has_space "$auth0_jwks_url"; then
      add_error "auth0_jwks_url must be an https URL without spaces."
    fi
  fi

  if [[ -n "$public_base_url" ]]; then
    if [[ "$public_base_url" != https://* ]] || has_space "$public_base_url"; then
      add_error "public_base_url must start with https:// and contain no spaces."
    fi
  fi
fi

if [[ -z "$aws_region" ]]; then
  add_error "AWS_REGION is not set and aws_region is missing from ${tfvars_file}."
fi

if [[ "$tls_cert_valid" == "true" && "$aws_ready" == "true" && -n "$aws_region" ]]; then
  if cert_status="$(aws --region "$aws_region" acm describe-certificate --certificate-arn "$tls_cert" --query 'Certificate.Status' --output text 2>/dev/null)"; then
    if [[ "$cert_status" != "ISSUED" ]]; then
      add_error "tls_cert ACM certificate status is ${cert_status}; expected ISSUED."
    fi
  else
    add_error "tls_cert could not be described in ACM in AWS_REGION=${aws_region}."
  fi
fi

if [[ ${#errors[@]} -gt 0 ]]; then
  printf 'Preflight failed:\n' >&2
  for error in "${errors[@]}"; do
    printf -- '- %s\n' "$error" >&2
  done
  exit 1
fi

printf 'Preflight passed: %s\n' "$tfvars_file"
