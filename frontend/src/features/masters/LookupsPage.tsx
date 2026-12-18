import { useState } from 'react'
import { Can } from '../../auth/auth-context'
import { LOOKUP_KINDS, type LookupKind, useAddLookup, useLookup } from '../../data/queries'
import { ApiError } from '../../lib/api'
import { Notice } from '../../ui/Notice'
import { SelectField, TextField } from '../../ui/Field'
import { Button } from '@/components/ui/button'
import { Panel } from '@/ui/Panel'

/** The dropdown lists used on documents. Adding a name that already exists (any case or spacing) reuses the existing one. */
export function LookupsPage() {
  const [kind, setKind] = useState<LookupKind>('style')
  const [name, setName] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const { data = [], isPending } = useLookup(kind)
  const add = useAddLookup(kind)
  const failure = add.error instanceof ApiError ? add.error.fieldMessages.name ?? add.error.message : undefined

  const submit = () => {
    if (!name.trim()) return
    const existing = data.find((option) => option.name.toLowerCase() === name.trim().replace(/\s+/g, ' ').toLowerCase())
    add.mutate(name, {
      onSuccess: (option) => {
        setMessage(existing ? `"${option.name}" already exists.` : `Added "${option.name}".`)
        setName('')
      },
    })
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1>Dropdown lists</h1>
      </div>
      <Panel>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SelectField
            label="List"
            value={kind}
            onChange={(next) => { setKind(next as LookupKind); setMessage(null); add.reset() }}
            options={LOOKUP_KINDS.map((entry) => ({ value: entry.kind, label: entry.label }))}
            placeholder="Choose a list"
          />
          <Can I="create" a="Lookup">
            <form
              onSubmit={(event) => { event.preventDefault(); submit() }}
              className="flex items-end gap-2"
            >
              <div className="flex-1">
                <TextField label="Add an option" value={name} onChange={setName} error={failure} maxLength={150} />
              </div>
              <Button type="submit" disabled={add.isPending || !name.trim()}>
                Add
              </Button>
            </form>
          </Can>
        </div>
        {message ? <Notice>{message}</Notice> : null}
      </Panel>
      <Panel>
        <h2>{LOOKUP_KINDS.find((entry) => entry.kind === kind)?.label} options ({data.length})</h2>
        {isPending ? <p role="status">Loading…</p> : data.length === 0 ? <p className="text-muted-foreground">No options yet.</p> : (
          <ul className="m-0 columns-56 list-disc pl-5">
            {data.map((option) => (
              <li key={option.id}>{option.name}</li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  )
}
