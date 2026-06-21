#!/usr/bin/env bash
set -euo pipefail

failures=0
tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT

pass() {
  local detail
  detail="$(one_line "$2")"
  printf 'PASS %s %s\n' "$1" "$detail"
}

fail() {
  local detail
  detail="$(one_line "$2")"
  printf 'FAIL %s %s\n' "$1" "$detail"
  failures=$((failures + 1))
}

one_line() {
  printf '%s' "$1" | tr '\r\n' ' ' | sed 's/[[:space:]][[:space:]]*/ /g; s/[[:space:]]$//'
}

require_base_url() {
  if [[ -z "${BASE_URL:-}" ]]; then
    fail "input" "BASE_URL=missing"
    exit 2
  fi

  BASE_URL="${BASE_URL%/}"
  if [[ -z "$BASE_URL" ]]; then
    fail "input" "BASE_URL=empty"
    exit 2
  fi
}

http_get() {
  local path="$1"
  local headers="$2"
  local body="$3"
  local errors="${headers}.errors"
  local status
  local curl_exit=0

  status="$(curl -sS -D "$headers" -o "$body" -w '%{http_code}' "${BASE_URL}${path}" 2>"$errors")" ||
    curl_exit=$?
  if [[ "$curl_exit" -ne 0 ]]; then
    printf 'curl_exit=%s curl_error=%s' "$curl_exit" "$(one_line "$(<"$errors")")"
    return 1
  fi

  printf '%s' "$status"
}

expect_get_status() {
  local name="$1"
  local path="$2"
  local expected="$3"
  local headers="${tmpdir}/${name}.headers"
  local body="${tmpdir}/${name}.body"
  local status
  local request_exit=0

  status="$(http_get "$path" "$headers" "$body")" || request_exit=$?
  if [[ "$request_exit" -ne 0 ]]; then
    fail "$name" "$status path=${path}"
    return
  fi

  if [[ "$status" == "$expected" ]]; then
    pass "$name" "status=${status} path=${path}"
  else
    fail "$name" "status=${status} expected=${expected} path=${path}"
  fi
}

expect_protected_resource_metadata() {
  local name="oauth_protected_resource"
  local headers="${tmpdir}/${name}.headers"
  local body="${tmpdir}/${name}.body"
  local status
  local request_exit=0

  status="$(http_get "/.well-known/oauth-protected-resource" "$headers" "$body")" ||
    request_exit=$?
  if [[ "$request_exit" -ne 0 ]]; then
    fail "$name" "$status path=/.well-known/oauth-protected-resource"
    return
  fi

  case "$status" in
    2?? | 3??)
      pass "$name" "status=${status} path=/.well-known/oauth-protected-resource"
      ;;
    *)
      fail "$name" "status=${status} expected=2xx_or_3xx path=/.well-known/oauth-protected-resource"
      ;;
  esac
}

header_value() {
  local header_name="$1"
  local headers_file="$2"

  awk -v name="$header_name" '
    BEGIN { target = tolower(name) ":" }
    tolower($0) ~ "^" target {
      sub(/\r$/, "")
      sub(/^[^:]*:[[:space:]]*/, "")
      print
      exit
    }
  ' "$headers_file"
}

expect_mcp_bearer_challenge() {
  local name="mcp_bearer_challenge"
  local headers="${tmpdir}/${name}.headers"
  local body="${tmpdir}/${name}.body"
  local status
  local request_exit=0
  local challenge
  local expected_challenge

  status="$(http_get "/mcp" "$headers" "$body")" || request_exit=$?
  if [[ "$request_exit" -ne 0 ]]; then
    fail "$name" "$status path=/mcp"
    return
  fi

  challenge="$(header_value "WWW-Authenticate" "$headers")"
  expected_challenge="Bearer resource_metadata=\"${BASE_URL}/.well-known/oauth-protected-resource/mcp\""

  if [[ "$status" != "401" ]]; then
    fail "$name" "status=${status} expected=401 path=/mcp"
  elif [[ "$challenge" != "$expected_challenge" ]]; then
    fail "$name" "www_authenticate=$(shell_quote "$challenge") expected=$(shell_quote "$expected_challenge")"
  else
    pass "$name" "status=401 www_authenticate=expected path=/mcp"
  fi
}

shell_quote() {
  local value="$1"
  printf '%q' "$value"
}

decode_token_scopes() {
  node - "$TOKEN" <<'NODE'
const token = process.argv[2] || ''
const parts = token.split('.')
if (parts.length < 2 || !parts[1]) {
  throw new Error('token_payload_missing')
}

const payloadPart = parts[1].replace(/-/g, '+').replace(/_/g, '/')
const paddedPayload = payloadPart + '='.repeat((4 - (payloadPart.length % 4)) % 4)
const payload = JSON.parse(Buffer.from(paddedPayload, 'base64').toString('utf8'))
const scopes = new Set()

if (Array.isArray(payload.permissions)) {
  for (const permission of payload.permissions) scopes.add(String(permission))
} else if (typeof payload.permissions === 'string') {
  scopes.add(payload.permissions)
}

if (typeof payload.scope === 'string') {
  for (const scope of payload.scope.split(/\s+/).filter(Boolean)) scopes.add(scope)
}

for (const scope of [...scopes].sort()) console.log(scope)
NODE
}

scope_list_contains() {
  local needle="$1"
  local scope

  while IFS= read -r scope; do
    [[ "$scope" == "$needle" ]] && return 0
  done <<<"$decoded_scopes"

  return 1
}

json_rpc_post() {
  local method="$1"
  local headers="$2"
  local body="$3"
  local errors="${headers}.errors"
  local status
  local curl_exit=0

  status="$(
    curl -sS -D "$headers" -o "$body" -w '%{http_code}' \
      --request POST "${BASE_URL}/mcp" \
      --header "Authorization: Bearer ${TOKEN}" \
      --header 'accept: application/json, text/event-stream' \
      --header 'content-type: application/json' \
      --data "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"${method}\"}" \
      2>"$errors"
  )" || curl_exit=$?

  if [[ "$curl_exit" -ne 0 ]]; then
    printf 'curl_exit=%s curl_error=%s' "$curl_exit" "$(one_line "$(<"$errors")")"
    return 1
  fi

  printf '%s' "$status"
}

expect_json_rpc_list() {
  local method="$1"
  local name="${method//\//_}"
  local headers="${tmpdir}/${name}.headers"
  local body="${tmpdir}/${name}.body"
  local status
  local request_exit=0
  local parse_output
  local parse_exit=0

  status="$(json_rpc_post "$method" "$headers" "$body")" || request_exit=$?
  if [[ "$request_exit" -ne 0 ]]; then
    fail "$name" "$status method=${method}"
    return
  fi

  if [[ "$status" != "200" ]]; then
    fail "$name" "status=${status} expected=200 method=${method}"
    return
  fi

  parse_output="$(
    node - "$body" "$method" "$read_scope" "$admin_scope" <<'NODE'
const fs = require('fs')

const [bodyFile, method, readScope, adminScope] = process.argv.slice(2)
const text = fs.readFileSync(bodyFile, 'utf8')

function parseJsonRpcPayload(raw) {
  const trimmed = raw.trim()
  if (!trimmed) throw new Error('empty_body')
  if (trimmed.startsWith('{')) return JSON.parse(trimmed)

  const data = raw
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.replace(/^data:[ ]?/, ''))
    .join('\n')
    .trim()

  if (!data) throw new Error('missing_sse_data')
  return JSON.parse(data)
}

function valuesFor(message, currentMethod) {
  if (!message || typeof message !== 'object') throw new Error('invalid_json_rpc_message')
  if (message.error) throw new Error(`json_rpc_error:${JSON.stringify(message.error)}`)
  if (!message.result || typeof message.result !== 'object') throw new Error('missing_result')

  if (currentMethod === 'tools/list') {
    const tools = message.result.tools
    if (!Array.isArray(tools)) throw new Error('missing_tools')
    return tools.map((tool) => tool && tool.name)
  }

  if (currentMethod === 'resources/list') {
    const resources = message.result.resources
    if (!Array.isArray(resources)) throw new Error('missing_resources')
    return resources.map((resource) => resource && resource.uri)
  }

  if (currentMethod === 'resources/templates/list') {
    const templates = message.result.resourceTemplates
    if (!Array.isArray(templates)) throw new Error('missing_resource_templates')
    return templates.map((template) => template && template.uriTemplate)
  }

  if (currentMethod === 'prompts/list') {
    const prompts = message.result.prompts
    if (!Array.isArray(prompts)) throw new Error('missing_prompts')
    return prompts.map((prompt) => prompt && prompt.name)
  }

  throw new Error(`unknown_method:${currentMethod}`)
}

function expectedFor(currentMethod, hasRead, hasAdmin) {
  if (currentMethod === 'tools/list') return hasRead ? ['example_ping'] : []
  if (currentMethod === 'resources/list') return hasRead ? ['example://items/demo', 'example://status'] : []
  if (currentMethod === 'resources/templates/list') return hasRead ? ['example://items/{id}'] : []
  if (currentMethod === 'prompts/list') return hasAdmin ? ['example_summary'] : []
  throw new Error(`unknown_method:${currentMethod}`)
}

const hasRead = readScope === '1'
const hasAdmin = adminScope === '1'
const expected = expectedFor(method, hasRead, hasAdmin)
const actual = valuesFor(parseJsonRpcPayload(text), method).map(String).sort()
const expectedSorted = [...expected].sort()
const unexpected = actual.filter((value) => !expectedSorted.includes(value))
const missing = expectedSorted.filter((value) => !actual.includes(value))

if (unexpected.length > 0 || missing.length > 0) {
  throw new Error(
    `capability_mismatch actual=${actual.join(',') || '-'} expected=${expectedSorted.join(',') || '-'} missing=${missing.join(',') || '-'} unexpected=${unexpected.join(',') || '-'}`,
  )
}

if (expectedSorted.length === 0) {
  console.log(`EMPTY expected_by_scope actual=-`)
} else {
  console.log(`OK actual=${actual.join(',')}`)
}
NODE
  )" || parse_exit=$?

  if [[ "$parse_exit" -ne 0 ]]; then
    fail "$name" "status=200 parse=${parse_output} method=${method}"
  elif [[ "$parse_output" == EMPTY* ]]; then
    pass "$name" "status=200 outcome=${parse_output} method=${method}"
  else
    pass "$name" "status=200 outcome=${parse_output} method=${method}"
  fi
}

run_authenticated_checks() {
  local decode_output
  local decode_exit=0

  if ! command -v node >/dev/null 2>&1; then
    fail "dependency_node" "node=missing authenticated_checks=required"
    return
  fi

  decode_output="$(decode_token_scopes 2>&1)" || decode_exit=$?
  if [[ "$decode_exit" -ne 0 ]]; then
    fail "token_scopes" "decode=failed reason=$(shell_quote "$decode_output")"
    return
  fi

  decoded_scopes="$decode_output"
  read_scope=0
  admin_scope=0
  if scope_list_contains "example:read"; then
    read_scope=1
  fi
  if scope_list_contains "example:admin"; then
    admin_scope=1
  fi

  pass "token_scopes" "decoded=true example_read=${read_scope} example_admin=${admin_scope}"
  expect_json_rpc_list "tools/list"
  expect_json_rpc_list "resources/list"
  expect_json_rpc_list "resources/templates/list"
  expect_json_rpc_list "prompts/list"
}

require_base_url

expect_get_status "health" "/health" "200"
expect_get_status "ready" "/ready" "200"
expect_protected_resource_metadata
expect_mcp_bearer_challenge

if [[ -n "${TOKEN:-}" ]]; then
  run_authenticated_checks
else
  pass "authenticated_checks" "skipped TOKEN=unset"
fi

if [[ "$failures" -gt 0 ]]; then
  exit 1
fi
