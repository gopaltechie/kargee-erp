import type { FormEvent, ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
      <div className="sticky top-12 z-10 -mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 border-b bg-background/95 px-4 py-2.5 backdrop-blur lg:-mx-6 lg:px-6 print:static print:border-0">
        <div className="min-w-0">
          <Link to={backTo} className="inline-flex items-center gap-1 text-[0.8125rem] print:hidden">
            <ArrowLeft className="size-3.5" aria-hidden="true" /> {backLabel}
          </Link>
          <h1 className="truncate">{title}</h1>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {actions}
          {allowed ? (
            <Button type="submit" disabled={saving || loading}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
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
      {loading ? <p className="p-8 text-center text-muted-foreground" role="status">Loading…</p> : <fieldset disabled={!allowed || saving} className="m-0 min-w-0 border-0 p-0">{children}</fieldset>}
    </form>
  )
}
