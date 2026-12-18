/** Line errors such as `lines.1.weight` listed as "Line 2: weight must be …" under the grid. */
export function lineErrorList(fieldMessages: Record<string, string>, prefix: string): string[] {
  const out: string[] = []
  for (const [field, message] of Object.entries(fieldMessages)) {
    const match = new RegExp(`^${prefix}\\.(\\d+)\\.(.+)$`).exec(field)
    if (match) out.push(`Line ${Number(match[1]) + 1}: ${match[2]} ${message}`)
    else if (field === prefix) out.push(message)
  }
  return out
}

/** The message for one cell, if the server sent one. */
export const cellError = (fieldErrors: Record<string, string>, prefix: string, index: number, key: string): string | undefined => fieldErrors[`${prefix}.${index}.${key}`]
