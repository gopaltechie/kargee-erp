import type { ReactNode } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from 'cn'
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
      <h2 className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">{title}</h2>
      <div className="rounded-lg border">
        <Table className="min-w-[44rem]">
          <TableHeader>
            <TableRow className="border-b-2 bg-muted/70 hover:bg-muted/70">
              <TableHead scope="col" className="w-10 px-2 text-[0.6875rem] font-semibold tracking-wider text-muted-foreground uppercase">#</TableHead>
              {columns.map((column) => (
                <TableHead key={column.header} scope="col" className={cn('px-2 text-[0.6875rem] font-semibold tracking-wider text-muted-foreground uppercase', column.numeric && 'text-right')}>
                  {column.header}
                </TableHead>
              ))}
              <TableHead scope="col" className="px-2"><span className="sr-only">Remove</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((line, index) => (
              <TableRow key={index}>
                <TableCell className="p-1.5 text-muted-foreground">{index + 1}</TableCell>
                {columns.map((column) => (
                  <TableCell key={column.header} className={cn('p-1.5 align-top whitespace-normal [&_input]:min-w-24 [&_select]:min-w-24', column.narrow && '[&_input]:min-w-[4.5rem]')}>
                    {column.render(line, index, (patch) => setLine(index, patch))}
                  </TableCell>
                ))}
                <TableCell className="p-1.5">
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove line ${index + 1}`} disabled={lines.length <= minLines} onClick={() => onChange(lines.filter((_, at) => at !== index))}>
                    <Trash2 aria-hidden="true" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {messages.length > 0 ? (
        <Alert variant="destructive" className="mt-2">
          <ul className="list-disc pl-5">
            {messages.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...lines, newLine()])}>
          <Plus aria-hidden="true" /> {addLabel}
        </Button>
      </div>
    </section>
  )
}
