import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { api } from '../../lib/api'
import { formatDate, formatMoney, formatWeight } from '../../lib/format'
import { type Column, DataTable } from '../../ui/DataTable'
import { DateField } from '../../ui/Field'
import { ErrorNotice } from '../../ui/Notice'
import { EntitySelect, LookupSelect } from '../../ui/selects'

interface ReceivedRow {
  grnId: number
  grnNumber: string
  grnDate: string
  partyDcNo: string | null
  color: string | null
  count: string
  dcWt: string | null
  excess: string | null
  shortage: string | null
}

interface DeliveredRow {
  dcId: number
  dcNumber: string
  dcDate: string
  lineType: 'fabric' | 'yarn'
  description: string | null
  rolls: number
  weight: string
}

interface Tally {
  customer: { id: number; name: string }
  company: { id: number; name: string } | null
  received: ReceivedRow[]
  delivered: { fabric: DeliveredRow[]; yarn: DeliveredRow[] }
  totals: { dcWeight: string; excess: string; shortage: string; receivedTotal: string; deliveredFabric: string; deliveredYarn: string; deliveredTotal: string; difference: string }
}

const deliveredColumns: Array<Column<DeliveredRow>> = [
  { key: 'dc', header: 'DC', render: (row) => <Link to={`/challans/${row.dcId}`}>{row.dcNumber}</Link> },
  { key: 'date', header: 'Date', render: (row) => formatDate(row.dcDate) },
  { key: 'description', header: 'Description', render: (row) => row.description ?? '' },
  { key: 'rolls', header: 'Rolls', numeric: true, render: (row) => row.rolls },
  { key: 'weight', header: 'Weight (kg)', numeric: true, render: (row) => formatWeight(row.weight) },
]

const receivedColumns: Array<Column<ReceivedRow>> = [
  { key: 'grn', header: 'GRN', render: (row) => <Link to={`/grns/${row.grnId}`}>{row.grnNumber}</Link> },
  { key: 'date', header: 'Date', render: (row) => formatDate(row.grnDate) },
  { key: 'party', header: "Customer's DC", render: (row) => row.partyDcNo ?? '' },
  { key: 'count', header: 'Count', render: (row) => row.count },
  { key: 'color', header: 'Colour', render: (row) => row.color ?? '' },
  { key: 'dcWt', header: 'DC weight', numeric: true, render: (row) => formatWeight(row.dcWt) },
  { key: 'excess', header: 'Excess', numeric: true, render: (row) => formatWeight(row.excess) },
  { key: 'shortage', header: 'Shortage', numeric: true, render: (row) => formatWeight(row.shortage) },
]

/** Yarn received against fabric and yarn delivered, for one customer. */
export function TallyPage() {
  const [customerId, setCustomerId] = useState('')
  const [companyId, setCompanyId] = useState('')
  const [styleId, setStyleId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const report = useQuery({
    queryKey: ['tally', customerId, companyId, styleId, from, to],
    queryFn: ({ signal }) => api.get<Tally>('/reports/tally', { customerId, companyId, styleId, from, to }, signal),
    enabled: customerId !== '',
  })
  const data = report.data

  return (
    <>
      <div className="page-head">
        <h1>Tally statement</h1>
        <div className="actions">
          <button type="button" className="btn" onClick={() => window.print()} disabled={!data}>
            <Printer size={18} aria-hidden="true" /> Print
          </button>
        </div>
      </div>
      <div className="toolbar no-print" role="search">
        <EntitySelect label="Customer" path="/customers" value={customerId} onChange={setCustomerId} required />
        <EntitySelect label="Company (heading only)" path="/companies" value={companyId} onChange={setCompanyId} placeholder="None" />
        <LookupSelect label="Style" kind="style" value={styleId} onChange={setStyleId} />
        <DateField label="From" value={from} onChange={setFrom} />
        <DateField label="To" value={to} onChange={setTo} />
      </div>
      {customerId === '' ? <p className="empty">Choose a customer to see their tally.</p> : null}
      <ErrorNotice error={report.error} />
      {data ? (
        <>
          <div className="card">
            <h2>{data.customer.name}</h2>
            {data.company ? <p className="muted">{data.company.name}</p> : null}
            <div className="tiles" style={{ marginTop: '0.75rem' }}>
              <div className="tile"><span className="label">Yarn received</span><span className="value">{formatWeight(data.totals.receivedTotal)}</span></div>
              <div className="tile"><span className="label">Fabric delivered</span><span className="value">{formatWeight(data.totals.deliveredFabric)}</span></div>
              <div className="tile"><span className="label">Yarn delivered</span><span className="value">{formatWeight(data.totals.deliveredYarn)}</span></div>
              <div className="tile"><span className="label">Balance with us (kg)</span><span className="value">{formatWeight(data.totals.difference)}</span></div>
            </div>
            <p className="muted" style={{ marginTop: '0.5rem' }}>Received is counted by the customer's own DC weight. Sample lines are not included. A positive balance means more yarn came in than went out.</p>
          </div>
          <h2 style={{ margin: '1rem 0 0.5rem' }}>Yarn received</h2>
          <DataTable caption="Yarn received" columns={receivedColumns} rows={data.received} rowKey={(row) => `${row.grnId}-${row.count}-${row.color}-${row.dcWt}-${row.excess}`} empty="No yarn received in this period" />
          <h2 style={{ margin: '1rem 0 0.5rem' }}>Fabric delivered</h2>
          <DataTable caption="Fabric delivered" columns={deliveredColumns} rows={data.delivered.fabric} rowKey={(row) => `${row.dcId}-${row.description}-${row.weight}-${row.rolls}`} empty="No fabric delivered in this period" />
          <h2 style={{ margin: '1rem 0 0.5rem' }}>Yarn delivered</h2>
          <DataTable caption="Yarn delivered" columns={deliveredColumns} rows={data.delivered.yarn} rowKey={(row) => `${row.dcId}-${row.description}-${row.weight}-${row.rolls}`} empty="No yarn delivered in this period" />
        </>
      ) : null}
    </>
  )
}

interface OutstandingInvoice {
  invoiceId: number
  number: string
  invoiceDate: string
  netAmount: string
  balance: string
}

interface OutstandingReport {
  customers: Array<{ customerId: number; customer: string; invoiceCount: number; totalBalance: string; invoices: OutstandingInvoice[] }>
  invoiceCount: number
  grandTotal: string
}

const invoiceColumns: Array<Column<OutstandingInvoice>> = [
  { key: 'number', header: 'Invoice', render: (row) => <Link to={`/invoices/${row.invoiceId}`}>{row.number}</Link> },
  { key: 'date', header: 'Date', render: (row) => formatDate(row.invoiceDate) },
  { key: 'net', header: 'Invoice amount', numeric: true, render: (row) => formatMoney(row.netAmount) },
  { key: 'balance', header: 'Outstanding', numeric: true, render: (row) => formatMoney(row.balance) },
]

/** What each customer still owes, from live invoices only. */
export function OutstandingPage() {
  const [customerId, setCustomerId] = useState('')
  const [companyId, setCompanyId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const report = useQuery({
    queryKey: ['outstanding', customerId, companyId, from, to],
    queryFn: ({ signal }) => api.get<OutstandingReport>('/reports/outstanding', { customerId, companyId, from, to }, signal),
  })
  const data = report.data

  return (
    <>
      <div className="page-head">
        <h1>Customer outstanding</h1>
        <div className="actions">
          <button type="button" className="btn" onClick={() => window.print()} disabled={!data}>
            <Printer size={18} aria-hidden="true" /> Print
          </button>
        </div>
      </div>
      <div className="toolbar no-print" role="search">
        <EntitySelect label="Customer" path="/customers" value={customerId} onChange={setCustomerId} placeholder="All customers" />
        <EntitySelect label="Company" path="/companies" value={companyId} onChange={setCompanyId} placeholder="All companies" />
        <DateField label="Invoices from" value={from} onChange={setFrom} />
        <DateField label="Invoices to" value={to} onChange={setTo} />
      </div>
      <ErrorNotice error={report.error} />
      {report.isPending ? <p className="empty" role="status">Loading…</p> : null}
      {data ? (
        <>
          <div className="tiles">
            <div className="tile"><span className="label">Total outstanding</span><span className="value">{formatMoney(data.grandTotal)}</span></div>
            <div className="tile"><span className="label">Open invoices</span><span className="value">{data.invoiceCount}</span></div>
            <div className="tile"><span className="label">Customers owing</span><span className="value">{data.customers.length}</span></div>
          </div>
          {data.customers.length === 0 ? <p className="empty">Nothing is outstanding.</p> : null}
          {data.customers.map((entry) => (
            <section key={entry.customerId} style={{ marginTop: '1rem' }} aria-label={entry.customer}>
              <h2 style={{ marginBottom: '0.5rem' }}>
                {entry.customer} <span className="muted">· {entry.invoiceCount} invoice{entry.invoiceCount === 1 ? '' : 's'} · {formatMoney(entry.totalBalance)}</span>
              </h2>
              <DataTable caption={`Outstanding invoices of ${entry.customer}`} columns={invoiceColumns} rows={entry.invoices} rowKey={(row) => row.invoiceId} />
            </section>
          ))}
        </>
      ) : null}
    </>
  )
}
