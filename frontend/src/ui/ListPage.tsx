import { type ReactNode, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Can, useCan } from '../auth/auth-context'
import { type Page, usePage, useRemove } from '../data/queries'
import { ConfirmDialog } from './ConfirmDialog'
import { type Column, DataTable } from './DataTable'
import { DateField, type Option, SelectField, TextField } from './Field'
import { ErrorNotice } from './Notice'
import { Pagination } from './Pagination'
import { EntitySelect } from './selects'

export interface ListFilters {
  company?: boolean
  customer?: boolean
  supplier?: boolean
  dates?: boolean
  status?: Option[]
}

interface ListPageProps<T extends { id: number }> {
  title: string
  noun: string
  path: string
  basePath: string
  subject: string
  columns: Array<Column<T>>
  filters?: ListFilters
  /** Delete is offered for masters and for documents that may be deleted; invoices and receipts are cancelled instead. */
  deletable?: boolean
  /** The `id` column's label for the open link, e.g. the document number. */
  openLabel: (row: T) => string
  /** Query parameter the API reads the status filter from (default `status`). */
  statusParam?: string
  /** Extra buttons next to "New". */
  extra?: ReactNode
}

const PARAMS = ['q', 'page', 'companyId', 'customerId', 'supplierId', 'from', 'to', 'status'] as const

/** Search, filters, a table and pages: the same screen for every document and master. */
export function ListPage<T extends { id: number }>({ title, noun, path, basePath, subject, columns, filters = {}, deletable, openLabel, statusParam = 'status', extra }: ListPageProps<T>) {
  const [params, setParams] = useSearchParams()
  const can = useCan()
  const [pendingDelete, setPendingDelete] = useState<T | null>(null)
  const remove = useRemove(path)

  const value = (key: (typeof PARAMS)[number]) => params.get(key) ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const set = (key: (typeof PARAMS)[number], next: string) => {
    const copy = new URLSearchParams(params)
    if (next) copy.set(key, next)
    else copy.delete(key)
    if (key !== 'page') copy.delete('page')
    setParams(copy, { replace: true })
  }

  const query = { q: value('q'), page, pageSize: 25, companyId: value('companyId'), customerId: value('customerId'), supplierId: value('supplierId'), from: value('from'), to: value('to'), [statusParam]: value('status') }
  const { data, isPending, isFetching, error } = usePage<T>(path, query)

  const columnsWithActions: Array<Column<T>> = [
    ...columns,
    {
      key: 'actions',
      header: '',
      render: (row) => (
        <span className="flex justify-end gap-1">
          <Button asChild variant="ghost" size="icon" title="Open">
            <Link to={`${basePath}/${row.id}`} aria-label={`Open ${noun} ${openLabel(row)}`}>
              <Pencil aria-hidden="true" />
            </Link>
          </Button>
          {deletable && can('delete', subject) ? (
            <Button type="button" variant="ghost" size="icon" onClick={() => setPendingDelete(row)} aria-label={`Delete ${noun} ${openLabel(row)}`} title="Delete">
              <Trash2 aria-hidden="true" />
            </Button>
          ) : null}
        </span>
      ),
    },
  ]

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h1>{title}</h1>
        <div className="flex flex-wrap gap-2">
          {extra}
          <Can I="create" a={subject}>
            <Button asChild>
              <Link to={`${basePath}/new`}>
                <Plus aria-hidden="true" /> New {noun}
              </Link>
            </Button>
          </Can>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-1 items-end gap-3 rounded-md border bg-card p-3 shadow-xs sm:grid-cols-2 lg:grid-cols-4 print:hidden" role="search">
        <TextField label="Search" value={value('q')} onChange={(next) => set('q', next)} placeholder={`Search ${title.toLowerCase()}`} />
        {filters.company ? <EntitySelect label="Company" path="/companies" value={value('companyId')} onChange={(next) => set('companyId', next)} placeholder="All" /> : null}
        {filters.customer ? <EntitySelect label="Customer" path="/customers" value={value('customerId')} onChange={(next) => set('customerId', next)} placeholder="All" /> : null}
        {filters.supplier ? <EntitySelect label="Supplier" path="/suppliers" value={value('supplierId')} onChange={(next) => set('supplierId', next)} placeholder="All" /> : null}
        {filters.dates ? (
          <>
            <DateField label="From" value={value('from')} onChange={(next) => set('from', next)} />
            <DateField label="To" value={value('to')} onChange={(next) => set('to', next)} />
          </>
        ) : null}
        {filters.status ? <SelectField label="Status" value={value('status')} onChange={(next) => set('status', next)} options={filters.status} placeholder="All" /> : null}
      </div>

      <ErrorNotice error={error ?? remove.error} />
      <DataTable
        caption={title}
        columns={columnsWithActions}
        rows={data?.items ?? []}
        rowKey={(row) => row.id}
        loading={isPending || isFetching}
        empty={`No ${title.toLowerCase()} found`}
      />
      <Pagination page={page} pageSize={data?.pageSize ?? 25} total={(data as Page<T> | undefined)?.total ?? 0} onPage={(next) => set('page', String(next))} />

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${noun}?`}
        message={pendingDelete ? `${openLabel(pendingDelete)} will be deleted. This cannot be undone.` : ''}
        confirmLabel="Delete"
        danger
        busy={remove.isPending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return
          remove.mutate(pendingDelete.id, { onSettled: () => setPendingDelete(null) })
        }}
      />
    </>
  )
}
