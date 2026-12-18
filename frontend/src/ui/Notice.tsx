import type { ReactNode } from 'react'
import { Alert } from '@/components/ui/alert'
import { ApiError } from '../lib/api'

/** Shows a failed request. Field-level problems appear next to their fields; the rest are listed here. */
export function ErrorNotice({ error, showFields = false }: { error: unknown; showFields?: boolean }) {
  if (!error) return null
  if (!(error instanceof ApiError)) {
    return (
      <Alert variant="destructive" className="mb-3">
        <div>Something went wrong. Please try again.</div>
      </Alert>
    )
  }
  if (error.status === 403) {
    return (
      <Alert variant="destructive" className="mb-3">
        <div>Access restricted. You do not have permission for this.</div>
      </Alert>
    )
  }
  const listed = showFields ? error.errors : []
  return (
    <Alert variant="destructive" className="mb-3">
      <div>
        {error.status === 422 && error.errors.length > 0 && !showFields ? 'Please correct the highlighted fields.' : error.message}
        {listed.length > 0 ? (
          <ul className="mt-1 list-disc pl-5">
            {listed.map((item, index) => (
              <li key={`${item.field}-${index}`}>
                {item.field}: {item.message}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Alert>
  )
}

const VARIANT = { ok: 'success', warn: 'warning', error: 'destructive' } as const

export function Notice({ kind = 'ok', children }: { kind?: 'ok' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <Alert variant={VARIANT[kind]} role={kind === 'error' ? 'alert' : 'status'} className="mb-3">
      <div>{children}</div>
    </Alert>
  )
}
