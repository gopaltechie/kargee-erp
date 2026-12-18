import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useCan } from '../../auth/auth-context'
import { api } from '../../lib/api'
import { formatDate, formatMoney } from '../../lib/format'
import { DateField } from '../../ui/Field'
import { ErrorNotice } from '../../ui/Notice'
import { EntitySelect } from '../../ui/selects'
import { Tile } from '@/ui/Tile'

interface Dashboard {
  period: { from: string; to: string }
  invoices: number
  receipts: number
  grns: number
  challans: number
  salesTotal: string
  outstandingTotal: string
  unbilledChallans: number
}

/** Counts for a period (this fiscal year to today by default). Outstanding and un-billed challans are as of today. */
export function DashboardPage() {
  const can = useCan()
  const [companyId, setCompanyId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const { data, error, isPending } = useQuery({
    queryKey: ['dashboard', companyId, from, to],
    queryFn: ({ signal }) => api.get<Dashboard>('/dashboard', { companyId, from, to }, signal),
  })

  const tile = (label: string, value: string | number, to?: string, subject?: string) => (
    <Tile label={label} value={value} to={to && subject && can('read', subject) ? to : undefined} />
  )

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1>Dashboard</h1>
      </div>
      <div className="mb-3 flex flex-wrap items-end gap-2 print:hidden" role="search">
        <EntitySelect label="Company" path="/companies" value={companyId} onChange={setCompanyId} placeholder="All companies" />
        <DateField label="From" value={from} onChange={setFrom} hint={data && !from ? `Starting ${formatDate(data.period.from)}` : undefined} />
        <DateField label="To" value={to} onChange={setTo} hint={data && !to ? `Until ${formatDate(data.period.to)}` : undefined} />
      </div>
      <ErrorNotice error={error} />
      {isPending ? <p className="p-8 text-center text-muted-foreground" role="status">Loading…</p> : null}
      {data ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3">
          {tile('Sales (net of invoices)', formatMoney(data.salesTotal))}
          {tile('Outstanding today', formatMoney(data.outstandingTotal), '/reports/outstanding', 'OutstandingReport')}
          {tile('Invoices', data.invoices, '/invoices', 'Invoice')}
          {tile('Receipts', data.receipts, '/receipts', 'Receipt')}
          {tile('GRNs', data.grns, '/grns', 'Grn')}
          {tile('Delivery challans', data.challans, '/challans', 'Dc')}
          {tile('Challans not yet billed', data.unbilledChallans, '/challans?status=unbilled', 'Dc')}
        </div>
      ) : null}
    </>
  )
}
