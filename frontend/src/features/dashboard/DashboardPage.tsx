import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { useCan } from '../../auth/auth-context'
import { api } from '../../lib/api'
import { formatDate, formatMoney } from '../../lib/format'
import { DateField } from '../../ui/Field'
import { ErrorNotice } from '../../ui/Notice'
import { EntitySelect } from '../../ui/selects'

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

  const tile = (label: string, value: string | number, to?: string, subject?: string) =>
    to && subject && can('read', subject) ? (
      <Link className="tile" to={to}>
        <span className="label">{label}</span>
        <span className="value">{value}</span>
      </Link>
    ) : (
      <div className="tile">
        <span className="label">{label}</span>
        <span className="value">{value}</span>
      </div>
    )

  return (
    <>
      <div className="page-head">
        <h1>Dashboard</h1>
      </div>
      <div className="toolbar" role="search">
        <EntitySelect label="Company" path="/companies" value={companyId} onChange={setCompanyId} placeholder="All companies" />
        <DateField label="From" value={from} onChange={setFrom} hint={data && !from ? `Starting ${formatDate(data.period.from)}` : undefined} />
        <DateField label="To" value={to} onChange={setTo} hint={data && !to ? `Until ${formatDate(data.period.to)}` : undefined} />
      </div>
      <ErrorNotice error={error} />
      {isPending ? <p className="empty" role="status">Loading…</p> : null}
      {data ? (
        <div className="tiles">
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
