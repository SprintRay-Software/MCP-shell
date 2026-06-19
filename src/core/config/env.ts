export type EnvSource = Record<string, string | undefined>

export function requiredString(env: EnvSource, name: string): string {
  const value = optionalString(env, name)
  if (value === undefined) {
    throw new Error(`missing_required_env:${name}`)
  }
  return value
}

export function optionalString(
  env: EnvSource,
  name: string,
  defaultValue?: string,
): string | undefined {
  const value = env[name]
  if (value === undefined || value.trim() === '') {
    return defaultValue
  }
  return value
}

export function bool(env: EnvSource, name: string, defaultValue: boolean): boolean {
  const value = optionalString(env, name)
  if (value === undefined) {
    return defaultValue
  }
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase())
}

export function int(env: EnvSource, name: string, defaultValue: number): number {
  const value = optionalString(env, name)
  if (value === undefined) {
    return defaultValue
  }

  const normalized = value.trim()
  if (!/^-?\d+$/.test(normalized)) {
    throw new Error(`invalid_int_env:${name}`)
  }
  return Number.parseInt(normalized, 10)
}
