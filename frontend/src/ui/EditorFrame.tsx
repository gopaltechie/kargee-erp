import type { FormEvent, ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { useCan } from '../auth/auth-context'
import type { ApiError } from '../lib/api'
import { ErrorNotice, Notice } from './Notice'

interface EditorFrameProps {
  title: string
  backTo: string
  backLabel: string
  subject: string
  isNew: boolean
  loading: boolean
  saving: boolean
  saved: boolean
  error: ApiError | null
  /** Hide the save button, e.g. for a cancelled document. */
  readOnly?: boolean
  readOnlyReason?: string
  onSave: () => void
  actions?: ReactNode
  warnings?: string[]
  children: ReactNode
}

/** The page around every document and master form: title, back link, save, errors and the saved confirmation. */
export function EditorFrame({ title, backTo, backLabel, subject, isNew, loading, saving, saved, error, readOnly, readOnlyReason, onSave, actions, warnings, children }: EditorFrameProps) {
  const can = useCan()
  const allowed = can(isNew ? 'create' : 'update', subject) && !readOnly

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (allowed && !saving) onSave()
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="page-head">
        <div>
          <Link to={backTo} className="no-print" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
            <ArrowLeft size={16} aria-hidden="true" /> {backLabel}
          </Link>
          <h1>{title}</h1>
        </div>
        <div className="actions no-print">
          {actions}
          {allowed ? (
            <button type="submit" className="btn primary" disabled={saving || loading}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          ) : null}
        </div>
      </div>

      {readOnly && readOnlyReason ? <Notice kind="warn">{readOnlyReason}</Notice> : null}
      {!isNew && !can('update', subject) && !readOnly ? <Notice kind="warn">You can view this record but not change it.</Notice> : null}
      {saved ? <Notice>Saved.</Notice> : null}
      {warnings?.map((warning) => (
        <Notice key={warning} kind="warn">
          {warning}
        </Notice>
      ))}
      <ErrorNotice error={error} />
      {loading ? <p className="empty" role="status">Loading…</p> : <fieldset disabled={!allowed || saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>{children}</fieldset>}
    </form>
  )
}
