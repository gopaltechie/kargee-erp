import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../lib/api'
import { LOOKUP_KINDS, type LookupKind, useAddLookup, useEntityOptions, useLookup } from '../data/queries'
import { Can } from '../auth/auth-context'
import { Field, SelectField } from './Field'

interface EntitySelectProps {
  label: string
  /** List endpoint such as `/customers`. */
  path: string
  value: string
  onChange: (value: string) => void
  error?: string
  required?: boolean
  disabled?: boolean
  placeholder?: string
}

/** A master (customer, company, machine, supplier) as a dropdown. */
export function EntitySelect({ label, path, value, onChange, error, required, disabled, placeholder }: EntitySelectProps) {
  const { data = [], isPending } = useEntityOptions(path)
  return (
    <SelectField
      label={label}
      value={value}
      onChange={onChange}
      options={data}
      error={error}
      required={required}
      disabled={disabled}
      placeholder={isPending ? 'Loading…' : placeholder}
    />
  )
}

interface LookupSelectProps {
  label: string
  kind: LookupKind
  /** The option id as text, or an empty string for none. */
  value: string
  onChange: (value: string) => void
  error?: string
  required?: boolean
  disabled?: boolean
}

/** A dropdown list. Typing a value that does not exist adds it inline; an existing name returns the existing option. */
export function LookupSelect({ label, kind, value, onChange, error, required, disabled }: LookupSelectProps) {
  const { data = [], isPending } = useLookup(kind)
  const [adding, setAdding] = useState(false)
  return (
    <div>
      <SelectField
        label={label}
        value={value}
        onChange={onChange}
        options={data.map((option) => ({ value: String(option.id), label: option.name }))}
        error={error}
        required={required}
        disabled={disabled}
        placeholder={isPending ? 'Loading…' : undefined}
      />
      <Can I="create" a="Lookup">
        {adding ? (
          <AddOption kind={kind} onDone={(id) => { setAdding(false); if (id !== undefined) onChange(String(id)) }} />
        ) : (
          <Button type="button" variant="ghost" size="sm" className="mt-1" onClick={() => setAdding(true)} disabled={disabled}>
            <Plus aria-hidden="true" /> New {LOOKUP_KINDS.find((entry) => entry.kind === kind)?.label.toLowerCase()}
          </Button>
        )}
      </Can>
    </div>
  )
}

function AddOption({ kind, onDone }: { kind: LookupKind; onDone: (id?: number) => void }) {
  const [name, setName] = useState('')
  const add = useAddLookup(kind)
  const queryClient = useQueryClient()
  const failure = add.error instanceof ApiError ? add.error.message : undefined
  const save = () => {
    if (!name.trim()) return
    add.mutate(name, {
      onSuccess: async (option) => {
        await queryClient.invalidateQueries({ queryKey: ['lookup', kind] })
        onDone(option.id)
      },
    })
  }
  return (
    <Field label="New name" error={failure}>
      {({ id, describedBy, invalid }) => (
        <span className="flex gap-2">
          <Input
            id={id}
            value={name}
            maxLength={150}
            autoFocus
            aria-invalid={invalid}
            aria-describedby={describedBy}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') { event.preventDefault(); save() }
              if (event.key === 'Escape') onDone()
            }}
          />
          <Button type="button" size="sm" onClick={save} disabled={add.isPending}>Add</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => onDone()}>Cancel</Button>
        </span>
      )}
    </Field>
  )
}

/** A lookup dropdown for a table cell: no label, the column header names it. */
export function LookupCell({ label, kind, value, onChange, error }: { label: string; kind: LookupKind; value: string; onChange: (value: string) => void; error?: string }) {
  const { data = [] } = useLookup(kind)
  return (
    <>
      <NativeSelect aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={Boolean(error)} title={error}>
        <NativeSelectOption value="">—</NativeSelectOption>
        {data.map((option) => (
          <NativeSelectOption key={option.id} value={option.id}>
            {option.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {error ? <span className="text-sm text-destructive" role="alert">{error}</span> : null}
    </>
  )
}
