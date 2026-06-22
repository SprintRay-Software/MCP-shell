#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage: scripts/bootstrap-aws.sh [options]

Create the AWS bootstrap resources used by the ECS Fargate Terraform profile.
Run aws sso login before using this script.

Options:
  --bucket NAME       S3 state bucket name.
  --env ENV           Use the standard ECS Fargate per-env state key for ENV.
  --lock-table NAME   DynamoDB lock table name.
  --region REGION     AWS region for the backend resources.
  --state-key KEY     Terraform state key to print in backend.hcl.
  -h, --help          Show this help.

Environment:
  MCP_SHELL_TF_STATE_BUCKET  Same as --bucket.
  MCP_SHELL_TF_LOCK_TABLE    Same as --lock-table.
  MCP_SHELL_TF_STATE_KEY     Same as --state-key.
  AWS_REGION                 Default region. Falls back to AWS_DEFAULT_REGION or profile region.
USAGE
}

die() {
  printf 'error: %s\n' "$1" >&2
  exit 1
}

log() {
  printf '%s\n' "$1" >&2
}

need_command() {
  command -v "$1" >/dev/null 2>&1 || die "$1 is required but was not found on PATH."
}

bucket="${MCP_SHELL_TF_STATE_BUCKET:-}"
lock_table="${MCP_SHELL_TF_LOCK_TABLE:-mcp-shell-terraform-locks}"
region="${AWS_REGION:-${AWS_DEFAULT_REGION:-}}"
state_key="${MCP_SHELL_TF_STATE_KEY:-}"
env_name=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --bucket)
      [[ $# -ge 2 ]] || die "--bucket requires a value."
      bucket="$2"
      shift 2
      ;;
    --env)
      [[ $# -ge 2 ]] || die "--env requires a value."
      env_name="$2"
      shift 2
      ;;
    --lock-table)
      [[ $# -ge 2 ]] || die "--lock-table requires a value."
      lock_table="$2"
      shift 2
      ;;
    --region)
      [[ $# -ge 2 ]] || die "--region requires a value."
      region="$2"
      shift 2
      ;;
    --state-key)
      [[ $# -ge 2 ]] || die "--state-key requires a value."
      state_key="$2"
      shift 2
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      die "unknown option: $1"
      ;;
  esac
done

if [[ -n "$env_name" && -n "$state_key" ]]; then
  die "Use either --env or --state-key, not both."
fi

if [[ -n "$env_name" ]]; then
  [[ "$env_name" =~ ^[a-z0-9-]+$ ]] || die "--env must contain only lowercase letters, digits, and hyphens."
  state_key="mcp-shell/ecs-fargate/${env_name}/terraform.tfstate"
fi

if [[ -z "$state_key" ]]; then
  state_key="mcp-shell/ecs-fargate/terraform.tfstate"
fi

need_command aws

if ! account_id="$(aws sts get-caller-identity --query Account --output text 2>/dev/null)"; then
  die "AWS session is not active. Run 'aws sso login' and retry."
fi

if [[ -z "$region" ]]; then
  region="$(aws configure get region 2>/dev/null || true)"
fi

[[ -n "$region" ]] || die "AWS region is not configured. Set AWS_REGION or pass --region."

if [[ -z "$bucket" ]]; then
  bucket="mcp-shell-terraform-state-${account_id}-${region}"
fi

ensure_bucket() {
  local found
  if ! found="$(aws --region "$region" s3api list-buckets --query "contains(Buckets[].Name, '$bucket')" --output text 2>/dev/null)"; then
    die "Unable to list S3 buckets in this account."
  fi

  if [[ "$found" == "True" ]]; then
    log "found S3 bucket: $bucket (left unchanged)"
    return
  fi

  log "creating S3 bucket: $bucket"

  local create_args=(--region "$region" s3api create-bucket --bucket "$bucket")
  if [[ "$region" != "us-east-1" ]]; then
    create_args+=(--create-bucket-configuration "LocationConstraint=${region}")
  fi

  aws "${create_args[@]}" >/dev/null
  aws --region "$region" s3api wait bucket-exists --bucket "$bucket"
  aws --region "$region" s3api put-bucket-versioning \
    --bucket "$bucket" \
    --versioning-configuration Status=Enabled
  aws --region "$region" s3api put-bucket-encryption \
    --bucket "$bucket" \
    --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
  aws --region "$region" s3api put-public-access-block \
    --bucket "$bucket" \
    --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

  log "created S3 bucket: $bucket"
}

ensure_lock_table() {
  local output
  if output="$(aws --region "$region" dynamodb describe-table --table-name "$lock_table" 2>&1)"; then
    log "found DynamoDB lock table: $lock_table (left unchanged)"
    return
  fi

  if [[ "$output" != *ResourceNotFoundException* ]]; then
    printf '%s\n' "$output" >&2
    die "Unable to check DynamoDB lock table: $lock_table"
  fi

  log "creating DynamoDB lock table: $lock_table"
  aws --region "$region" dynamodb create-table \
    --table-name "$lock_table" \
    --attribute-definitions AttributeName=LockID,AttributeType=S \
    --key-schema AttributeName=LockID,KeyType=HASH \
    --billing-mode PAY_PER_REQUEST >/dev/null
  aws --region "$region" dynamodb wait table-exists --table-name "$lock_table"

  log "created DynamoDB lock table: $lock_table"
}

ensure_bucket
ensure_lock_table

cat <<EOF
bucket         = "$bucket"
key            = "$state_key"
region         = "$region"
dynamodb_table = "$lock_table"
encrypt        = true
EOF
