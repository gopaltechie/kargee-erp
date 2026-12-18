import type { ReactNode } from 'react'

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

/** Scrolls inside its own box on wide tables and stacks into cards below 640 px (each cell carries its header). */
export function DataTable<T>({ columns, rows, rowKey, loading, empty = 'Nothing to show yet', caption }: DataTableProps<T>) {
  return (
    <div className="table-wrap">
      <table className="stack">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={column.numeric ? 'num' : undefined}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) => (
                <td key={column.key} data-label={column.header} className={column.numeric ? 'num' : undefined}>
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {loading && rows.length === 0 ? <p className="empty" role="status">Loading…</p> : null}
      {!loading && rows.length === 0 ? <p className="empty">{empty}</p> : null}
    </div>
  )
}
