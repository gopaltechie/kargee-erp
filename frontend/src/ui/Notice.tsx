import type { ReactNode } from 'react'
import { ApiError } from '../lib/api'

/** Shows a failed request. Field-level problems appear next to their fields; the rest are listed here. */
export function ErrorNotice({ error, showFields = false }: { error: unknown; showFields?: boolean }) {
  if (!error) return null
  if (!(error instanceof ApiError)) {
    return (
      <div className="notice error" role="alert">
        Something went wrong. Please try again.
      </div>
    )
  }
  if (error.status === 403) {
    return (
      <div className="notice error" role="alert">
        Access restricted. You do not have permission for this.
      </div>
    )
  }
  const listed = showFields ? error.errors : []
  return (
    <div className="notice error" role="alert">
      {error.status === 422 && error.errors.length > 0 && !showFields ? 'Please correct the highlighted fields.' : error.message}
      {listed.length > 0 ? (
        <ul>
          {listed.map((item, index) => (
            <li key={`${item.field}-${index}`}>
              {item.field}: {item.message}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

export function Notice({ kind = 'ok', children }: { kind?: 'ok' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <div className={`notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  )
}
