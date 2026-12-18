import type { ReactNode } from 'react'
import { cn } from 'cn'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export interface Column<T> {
  key: string
  header: string
  render: (row: T) => ReactNode
  numeric?: boolean
}

interface DataTableProps<T> {
  columns: Array<Column<T>>
  rows: T[]
  rowKey: (row: T) => string | number
  loading?: boolean
  empty?: string
  caption: string
}

/** shadcn Table. Scrolls inside its own box when wide and stacks into cards below 640 px (each cell carries its header). */
export function DataTable<T>({ columns, rows, rowKey, loading, empty = 'Nothing to show yet', caption }: DataTableProps<T>) {
  return (
    <div className="overflow-hidden rounded-md border bg-card shadow-xs print:border-neutral-400 print:shadow-none">
      <Table className="max-sm:block">
        <caption className="sr-only">{caption}</caption>
        <TableHeader className="max-sm:sr-only">
          <TableRow className="border-b-2 bg-muted/70 hover:bg-muted/70">
            {columns.map((column) => (
              <TableHead key={column.key} scope="col" className={cn('h-9 px-3 text-[0.6875rem] font-semibold tracking-wider text-muted-foreground uppercase', column.numeric && 'text-right')}>
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="max-sm:block [&_tr:nth-child(even)]:bg-muted/30">
          {rows.map((row) => (
            <TableRow key={rowKey(row)} className="hover:bg-primary-soft/60 max-sm:block max-sm:px-3 max-sm:py-2">
              {columns.map((column) => (
                <TableCell
                  key={column.key}
                  data-label={column.header}
                  className={cn(
                    'px-3 py-2 align-top whitespace-normal lg:py-1.5',
                    column.numeric && 'text-right tabular-nums',
                    'max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:px-0 max-sm:py-1 max-sm:text-right',
                    'max-sm:before:text-xs max-sm:before:font-bold max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-label)] max-sm:before:text-left',
                    'max-sm:data-[label=""]:before:content-none',
                  )}
                >
                  {column.render(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {loading && rows.length === 0 ? <p className="p-8 text-center text-muted-foreground" role="status">Loading…</p> : null}
      {!loading && rows.length === 0 ? <p className="p-8 text-center text-muted-foreground">{empty}</p> : null}
    </div>
  )
}
