{{/*
Expand the chart name.
*/}}
{{- define "mcp-shell.name" -}}
{{- default .Chart.Name .Values.service_name | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{/*
Create a release-scoped name.
*/}}
{{- define "mcp-shell.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- $name := include "mcp-shell.name" . -}}
{{- if contains $name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{- define "mcp-shell.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "mcp-shell.selectorLabels" -}}
app.kubernetes.io/name: {{ include "mcp-shell.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "mcp-shell.labels" -}}
helm.sh/chart: {{ include "mcp-shell.chart" . }}
{{ include "mcp-shell.selectorLabels" . }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}

{{- define "mcp-shell.configMapName" -}}
{{- printf "%s-config" (include "mcp-shell.fullname" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "mcp-shell.secretName" -}}
{{- if .Values.existingSecret.name -}}
{{- .Values.existingSecret.name -}}
{{- else if .Values.secret.name -}}
{{- .Values.secret.name -}}
{{- else if .Values.externalSecret.target.name -}}
{{- .Values.externalSecret.target.name -}}
{{- else -}}
{{- printf "%s-env" (include "mcp-shell.fullname" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "mcp-shell.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}
{{- default (include "mcp-shell.fullname" .) .Values.serviceAccount.name -}}
{{- else -}}
{{- default "default" .Values.serviceAccount.name -}}
{{- end -}}
{{- end -}}

{{- define "mcp-shell.validateSingleNode" -}}
{{- if ne (int .Values.replicaCount) 1 -}}
{{- fail "mcp-shell requires replicaCount=1 because the MCP transport is single-node and in-memory" -}}
{{- end -}}
{{- if ne .Values.strategy.type "Recreate" -}}
{{- fail "mcp-shell requires strategy.type=Recreate to avoid running two app instances during rollout" -}}
{{- end -}}
{{- end -}}
