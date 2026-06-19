export interface CapturedStdout<T> {
  result: T
  output: string
  lines: string[]
  records: unknown[]
}

export async function captureStdout<T>(callback: () => Promise<T> | T): Promise<CapturedStdout<T>> {
  const originalWrite = process.stdout.write
  let output = ''
  process.stdout.write = ((chunk: unknown) => {
    output += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
    return true
  }) as typeof process.stdout.write

  try {
    const result = await callback()
    return { result, output, lines: stdoutLines(output), records: parseJsonLines(output) }
  } finally {
    process.stdout.write = originalWrite
  }
}

export function stdoutLines(output: string): string[] {
  return output.split(/\r?\n/).filter(Boolean)
}

export function parseJsonLines(output: string): unknown[] {
  return stdoutLines(output).map((line) => JSON.parse(line) as unknown)
}
