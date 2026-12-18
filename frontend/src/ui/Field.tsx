import { type ReactNode, useId } from 'react'

interface FieldProps {
  label: string
  error?: string
  hint?: string
  required?: boolean
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode
}

/** Label, control, hint and error wired together for screen readers. */
export function Field({ label, error, hint, required, children }: FieldProps) {
  const id = useId()
  const messageId = `${id}-msg`
  const describedBy = error || hint ? messageId : undefined
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required ? <span className="req" aria-hidden="true"> *</span> : null}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {error ? (
        <span id={messageId} className="error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span id={messageId} className="hint">
          {hint}
        </span>
      ) : null}
    </div>
  )
}

interface TextFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  hint?: string
  required?: boolean
  readOnly?: boolean
  disabled?: boolean
  type?: 'text' | 'email' | 'tel' | 'date' | 'password' | 'time'
  inputMode?: 'decimal' | 'numeric' | 'text'
  maxLength?: number
  placeholder?: string
  autoComplete?: string
}

export function TextField({ label, value, onChange, error, hint, required, readOnly, disabled, type = 'text', inputMode, maxLength, placeholder, autoComplete }: TextFieldProps) {
  return (
    <Field label={label} error={error} hint={hint} required={required}>
      {({ id, describedBy, invalid }) => (
        <input
          id={id}
          className="input"
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          readOnly={readOnly}
          disabled={disabled}
          inputMode={inputMode}
          maxLength={maxLength}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          aria-required={required}
        />
      )}
    </Field>
  )
}

/** Numbers are typed as text and sent as text; the server keeps them as exact decimals. */
export function DecimalField(props: Omit<TextFieldProps, 'type' | 'inputMode'>) {
  return <TextField {...props} inputMode="decimal" />
}

export function DateField(props: Omit<TextFieldProps, 'type'>) {
  return <TextField {...props} type="date" />
}

interface TextAreaProps {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  maxLength?: number
  rows?: number
}

export function TextAreaField({ label, value, onChange, error, maxLength, rows }: TextAreaProps) {
  return (
    <Field label={label} error={error}>
      {({ id, describedBy, invalid }) => (
        <textarea
          id={id}
          className="textarea"
          value={value}
          rows={rows}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={describedBy}
        />
      )}
    </Field>
  )
}

export interface Option {
  value: string
  label: string
}

interface SelectProps {
  label: string
  value: string
  onChange: (value: string) => void
  options: Option[]
  error?: string
  required?: boolean
  disabled?: boolean
  placeholder?: string
}

export function SelectField({ label, value, onChange, options, error, required, disabled, placeholder = 'Select…' }: SelectProps) {
  return (
    <Field label={label} error={error} required={required}>
      {({ id, describedBy, invalid }) => (
        <select
          id={id}
          className="select"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          aria-required={required}
        >
          <option value="">{placeholder}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  )
}

export function CheckField({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  )
}

/** A bare input for table cells; the column header is its accessible name. */
export function CellInput({ label, value, onChange, error, inputMode, type = 'text', disabled, maxLength }: {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  inputMode?: 'decimal' | 'numeric' | 'text'
  type?: 'text' | 'time'
  disabled?: boolean
  maxLength?: number
}) {
  return (
    <>
      <input
        className="input"
        type={type}
        aria-label={label}
        value={value}
        disabled={disabled}
        inputMode={inputMode}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        title={error}
      />
      {error ? <span className="error" role="alert">{error}</span> : null}
    </>
  )
}
