import { useMemo } from 'react'
import { Printer } from 'lucide-react'
import { EditorFrame } from '../../ui/EditorFrame'
import { CellInput, DateField, TextAreaField } from '../../ui/Field'
import { LinesEditor, type LineColumn } from '../../ui/LinesEditor'
import { cellError } from '../../ui/line-errors'
import { ListPage } from '../../ui/ListPage'
import { LookupCell } from '../../ui/selects'
import { EntitySelect } from '../../ui/selects'
import { useEditor } from '../../data/useEditor'
import { amountInWords, formatDate, formatMoney, formatWeight, todayIso } from '../../lib/format'
import { calculateFigures } from '../../lib/money'
import { idOrNull, idText, orNull, str } from '../shared'
import { useRecordId } from './useRecordId'

interface PoLineRow {
  description: string
  hsnId: number | null
  weight: string
  rate: string
  per: 'Kgs' | 'Pcs'
}

interface PurchaseOrder {
  id: number
  number: string
  poDate: string
  companyId: number
  supplierId: number
  supplier: string
  deliveryDetails: string | null
  totalWeight: string
  totalAmount: string
  lines: PoLineRow[]
}

interface PoLineForm {
  description: string
  hsnId: string
  weight: string
  rate: string
  per: 'Kgs' | 'Pcs'
}

interface PoForm {
  companyId: string
  supplierId: string
  poDate: string
  deliveryDetails: string
  lines: PoLineForm[]
}

const emptyLine = (): PoLineForm => ({ description: '', hsnId: '', weight: '', rate: '', per: 'Kgs' })
const empty = (): PoForm => ({ companyId: '', supplierId: '', poDate: todayIso(), deliveryDetails: '', lines: [emptyLine()] })

const fromServer = (po: PurchaseOrder): PoForm => ({
  companyId: idText(po.companyId),
  supplierId: idText(po.supplierId),
  poDate: po.poDate,
  deliveryDetails: str(po.deliveryDetails),
  lines: po.lines.map((line) => ({ description: line.description, hsnId: idText(line.hsnId), weight: str(line.weight), rate: str(line.rate), per: line.per })),
})

const toPayload = (form: PoForm) => ({
  companyId: Number(form.companyId) || null,
  supplierId: Number(form.supplierId) || null,
  poDate: form.poDate,
  deliveryDetails: orNull(form.deliveryDetails),
  lines: form.lines.map((line) => ({ description: line.description.trim(), hsnId: idOrNull(line.hsnId), weight: line.weight.trim(), rate: line.rate.trim(), per: line.per })),
})

export function PurchaseOrderList() {
  return (
    <ListPage<PurchaseOrder>
      title="Purchase orders"
      noun="purchase order"
      path="/purchase-orders"
      basePath="/purchase-orders"
      subject="Po"
      deletable
      openLabel={(row) => row.number}
      filters={{ company: true, supplier: true, dates: true }}
      columns={[
        { key: 'number', header: 'Number', render: (row) => row.number },
        { key: 'date', header: 'Date', render: (row) => formatDate(row.poDate) },
        { key: 'supplier', header: 'Supplier', render: (row) => row.supplier },
        { key: 'weight', header: 'Weight (kg)', numeric: true, render: (row) => formatWeight(row.totalWeight) },
        { key: 'amount', header: 'Amount', numeric: true, render: (row) => formatMoney(row.totalAmount) },
      ]}
    />
  )
}

function poColumns(errors: Record<string, string>, amounts: Array<string | null>): Array<LineColumn<PoLineForm>> {
  return [
    { header: 'Description', render: (line, index, set) => <CellInput label="Description" value={line.description} onChange={(description) => set({ description })} error={cellError(errors, 'lines', index, 'description')} /> },
    { header: 'HSN', render: (line, index, set) => <LookupCell label="HSN" kind="hsn" value={line.hsnId} onChange={(hsnId) => set({ hsnId })} error={cellError(errors, 'lines', index, 'hsnId')} /> },
    { header: 'Weight', narrow: true, numeric: true, render: (line, index, set) => <CellInput label="Weight" inputMode="decimal" value={line.weight} onChange={(weight) => set({ weight })} error={cellError(errors, 'lines', index, 'weight')} /> },
    { header: 'Rate', narrow: true, numeric: true, render: (line, index, set) => <CellInput label="Rate" inputMode="decimal" value={line.rate} onChange={(rate) => set({ rate })} error={cellError(errors, 'lines', index, 'rate')} /> },
    {
      header: 'Per',
      narrow: true,
      render: (line, _index, set) => (
        <select className="select" aria-label="Per" value={line.per} onChange={(event) => set({ per: event.target.value as 'Kgs' | 'Pcs' })}>
          <option value="Kgs">Kgs</option>
          <option value="Pcs">Pcs</option>
        </select>
      ),
    },
    { header: 'Amount', numeric: true, render: (_line, index) => <span className="num">{amounts[index] ? formatMoney(amounts[index]) : ''}</span> },
  ]
}

export function PurchaseOrderFormPage() {
  const id = useRecordId()
  const editor = useEditor<PoForm, PurchaseOrder>({ path: '/purchase-orders', route: '/purchase-orders', id, empty, fromServer, toPayload })
  const { form, patch, fieldErrors: errors, doc } = editor
  // A purchase order carries no tax: only the line amounts and their total.
  const figures = useMemo(() => calculateFigures(form.lines, { cgst: '', sgst: '', igst: '' }), [form.lines])

  return (
    <EditorFrame
      title={editor.isNew ? 'New purchase order' : `Purchase order ${doc?.number ?? ''}`}
      backTo="/purchase-orders"
      backLabel="Purchase orders"
      subject="Po"
      isNew={editor.isNew}
      loading={editor.loading}
      saving={editor.saving}
      saved={editor.saved}
      error={editor.error}
      onSave={() => void editor.save()}
      actions={doc ? <button type="button" className="btn" onClick={() => window.print()}><Printer size={18} aria-hidden="true" /> Print</button> : null}
    >
      <div className="card">
        <div className="form-grid cols-3">
          <EntitySelect label="Company" path="/companies" value={form.companyId} onChange={(companyId) => patch({ companyId })} error={errors.companyId} required disabled={!editor.isNew} />
          <EntitySelect label="Supplier" path="/suppliers" value={form.supplierId} onChange={(supplierId) => patch({ supplierId })} error={errors.supplierId} required />
          <DateField label="PO date" value={form.poDate} onChange={(poDate) => patch({ poDate })} error={errors.poDate} required />
        </div>
        <TextAreaField label="Delivery details" value={form.deliveryDetails} onChange={(deliveryDetails) => patch({ deliveryDetails })} error={errors.deliveryDetails} maxLength={1000} />
      </div>
      <div className="card">
        <LinesEditor<PoLineForm> lines={form.lines} onChange={(lines) => patch({ lines })} newLine={emptyLine} errorPrefix="lines" fieldErrors={errors} columns={poColumns(errors, figures.lineAmounts)} />
        <div className="totals">
          <div><span>Total weight</span><span className="num">{formatWeight(figures.totalWeight)} kg</span></div>
          <div className="grand"><span>Total amount</span><span className="num">{formatMoney(figures.totalAmount)}</span></div>
        </div>
        <p style={{ marginTop: '0.5rem' }}><strong>Amount in words:</strong> {amountInWords(figures.totalAmount)}</p>
      </div>
    </EditorFrame>
  )
}
