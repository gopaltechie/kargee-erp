import type { ReactNode } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { lineErrorList } from './line-errors'

export interface LineColumn<T> {
  header: string
  narrow?: boolean
  numeric?: boolean
  /** `fieldErrors` keys for this cell look like `lines.2.weight`; pass the part after the index as `errorKey`. */
  render: (line: T, index: number, set: (patch: Partial<T>) => void) => ReactNode
}

interface LinesEditorProps<T> {
  title?: string
  lines: T[]
  onChange: (lines: T[]) => void
  columns: Array<LineColumn<T>>
  newLine: () => T
  /** Name used in server error paths, such as `lines` or `rolls`. */
  errorPrefix: string
  fieldErrors: Record<string, string>
  minLines?: number
  addLabel?: string
}

/** An editable table of lines: add, remove, and the server's per-line messages listed under the grid ("Line 2: …"). */
export function LinesEditor<T>({ title = 'Lines', lines, onChange, columns, newLine, errorPrefix, fieldErrors, minLines = 1, addLabel = 'Add line' }: LinesEditorProps<T>) {
  const messages = lineErrorList(fieldErrors, errorPrefix)
  const setLine = (index: number, patch: Partial<T>) => onChange(lines.map((line, at) => (at === index ? { ...line, ...patch } : line)))

  return (
    <section aria-label={title}>
      <h2 style={{ marginBottom: '0.5rem' }}>{title}</h2>
      <div className="lines">
        <table>
          <thead>
            <tr>
              <th scope="col" style={{ width: '2.5rem' }}>#</th>
              {columns.map((column) => (
                <th key={column.header} scope="col" className={column.numeric ? 'num' : undefined}>
                  {column.header}
                </th>
              ))}
              <th scope="col"><span className="sr-only">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={index}>
                <td className="muted">{index + 1}</td>
                {columns.map((column) => (
                  <td key={column.header} className={column.narrow ? 'narrow' : undefined}>
                    {column.render(line, index, (patch) => setLine(index, patch))}
                  </td>
                ))}
                <td>
                  <button type="button" className="icon-btn" aria-label={`Remove line ${index + 1}`} disabled={lines.length <= minLines} onClick={() => onChange(lines.filter((_, at) => at !== index))}>
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {messages.length > 0 ? (
        <div className="notice error" role="alert" style={{ marginTop: '0.5rem' }}>
          <ul>
            {messages.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="form-actions" style={{ marginTop: '0.5rem' }}>
        <button type="button" className="btn small" onClick={() => onChange([...lines, newLine()])}>
          <Plus size={16} aria-hidden="true" /> {addLabel}
        </button>
      </div>
    </section>
  )
}
