import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Printer } from 'lucide-react'
import { Can } from '../../auth/auth-context'
import { api } from '../../lib/api'
import { useEditor } from '../../data/useEditor'
import { useQueryClient } from '@tanstack/react-query'
import { amountInWords, formatDate, formatMoney, formatWeight, todayIso } from '../../lib/format'
import { calculateFigures } from '../../lib/money'
import { ConfirmDialog } from '../../ui/ConfirmDialog'
import { EditorFrame } from '../../ui/EditorFrame'
import { CellInput, DateField, DecimalField, TextAreaField, TextField } from '../../ui/Field'
import { LinesEditor, type LineColumn } from '../../ui/LinesEditor'
import { cellError } from '../../ui/line-errors'
import { ListPage } from '../../ui/ListPage'
import { ErrorNotice } from '../../ui/Notice'
import { LookupCell } from '../../ui/selects'
import { idOrNull, idText, orNull, str } from '../shared'
import { DocHeader, LinkPicker } from './parts'
import { useRecordId } from './useRecordId'
import { Button } from '@/components/ui/button'
import { Panel } from '@/ui/Panel'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { StatusBadge, type Tone } from '@/ui/StatusBadge'

interface InvoiceLineRow {
  dcId: number | null
  dcNumber: string | null
  description: string
  hsnId: number | null
  weight: string
  rate: string
  per: 'Kgs' | 'Pcs'
  amount: string
}

interface Invoice {
  id: number
  number: string
  invoiceDate: string
  companyId: number
  company: string
  customerId: number
  customer: string
  paymentTerms: string | null
  supplierRef: string | null
  otherReference: string | null
  buyerOrderNo: string | null
  buyerDate: string | null
  despatchDocNo: string | null
  despatchedThrough: string | null
  destination: string | null
  deliveryNoteDate: string | null
  deliveryDetails: string | null
  cgstPercent: string | null
  sgstPercent: string | null
  igstPercent: string | null
  totalWeight: string
  totalAmount: string
  cgstAmount: string
  sgstAmount: string
  igstAmount: string
  totalTaxAmount: string
  roundedOff: string
  netAmount: string
  outstanding: string
  status: 'pending' | 'paid' | 'cancelled'
  cancelledAt: string | null
  lines: InvoiceLineRow[]
  receipts: Array<{ id: number; number: string; applied: string; cancelled: boolean }>
  warnings: Array<{ dcId: number; message: string }>
}

interface InvoiceLineForm {
  dcId: string
  dcNumber: string
  description: string
  hsnId: string
  weight: string
  rate: string
  per: 'Kgs' | 'Pcs'
}

const TEXT_FIELDS = ['paymentTerms', 'supplierRef', 'otherReference', 'buyerOrderNo', 'despatchDocNo', 'despatchedThrough', 'destination', 'deliveryDetails'] as const
const DATE_FIELDS = ['buyerDate', 'deliveryNoteDate'] as const

interface InvoiceForm extends Record<(typeof TEXT_FIELDS)[number] | (typeof DATE_FIELDS)[number], string> {
  companyId: string
  customerId: string
  invoiceDate: string
  cgstPercent: string
  sgstPercent: string
  igstPercent: string
  dcIds: number[]
  lines: InvoiceLineForm[]
}

const emptyLine = (): InvoiceLineForm => ({ dcId: '', dcNumber: '', description: '', hsnId: '', weight: '', rate: '', per: 'Kgs' })

const empty = (): InvoiceForm => ({
  companyId: '', customerId: '', invoiceDate: todayIso(),
  paymentTerms: '', supplierRef: '', otherReference: '', buyerOrderNo: '', despatchDocNo: '', despatchedThrough: '', destination: '', deliveryDetails: '',
  buyerDate: '', deliveryNoteDate: '', cgstPercent: '', sgstPercent: '', igstPercent: '', dcIds: [], lines: [emptyLine()],
})

const fromServer = (invoice: Invoice): InvoiceForm => ({
  companyId: idText(invoice.companyId),
  customerId: idText(invoice.customerId),
  invoiceDate: invoice.invoiceDate,
  paymentTerms: str(invoice.paymentTerms), supplierRef: str(invoice.supplierRef), otherReference: str(invoice.otherReference),
  buyerOrderNo: str(invoice.buyerOrderNo), despatchDocNo: str(invoice.despatchDocNo), despatchedThrough: str(invoice.despatchedThrough),
  destination: str(invoice.destination), deliveryDetails: str(invoice.deliveryDetails),
  buyerDate: str(invoice.buyerDate), deliveryNoteDate: str(invoice.deliveryNoteDate),
  cgstPercent: str(invoice.cgstPercent), sgstPercent: str(invoice.sgstPercent), igstPercent: str(invoice.igstPercent),
  dcIds: [],
  lines: invoice.lines.map((line) => ({
    dcId: idText(line.dcId), dcNumber: str(line.dcNumber), description: line.description, hsnId: idText(line.hsnId),
    weight: str(line.weight), rate: str(line.rate), per: line.per,
  })),
})

const toPayload = (form: InvoiceForm) => ({
  companyId: Number(form.companyId) || null,
  customerId: Number(form.customerId) || null,
  invoiceDate: form.invoiceDate,
  paymentTerms: orNull(form.paymentTerms), supplierRef: orNull(form.supplierRef), otherReference: orNull(form.otherReference),
  buyerOrderNo: orNull(form.buyerOrderNo), buyerDate: orNull(form.buyerDate), despatchDocNo: orNull(form.despatchDocNo),
  despatchedThrough: orNull(form.despatchedThrough), destination: orNull(form.destination), deliveryNoteDate: orNull(form.deliveryNoteDate),
  deliveryDetails: orNull(form.deliveryDetails),
  cgstPercent: orNull(form.cgstPercent), sgstPercent: orNull(form.sgstPercent), igstPercent: orNull(form.igstPercent),
  lines: form.lines.map((line) => ({
    dcId: idOrNull(line.dcId),
    description: line.description.trim(),
    hsnId: idOrNull(line.hsnId),
    weight: line.weight.trim(),
    rate: line.rate.trim(),
    per: line.per,
  })),
})

const STATUS_BADGE: Record<Invoice['status'], { label: string; tone: Tone }> = {
  pending: { label: 'Pending', tone: 'warn' },
  paid: { label: 'Paid', tone: 'ok' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
}

export function InvoiceList() {
  return (
    <ListPage<Invoice>
      title="Invoices"
      noun="invoice"
      path="/invoices"
      basePath="/invoices"
      subject="Invoice"
      openLabel={(row) => row.number}
      filters={{ company: true, customer: true, dates: true, status: [{ value: 'pending', label: 'Pending' }, { value: 'paid', label: 'Paid' }, { value: 'cancelled', label: 'Cancelled' }] }}
      columns={[
        { key: 'number', header: 'Number', render: (row) => row.number },
        { key: 'date', header: 'Date', render: (row) => formatDate(row.invoiceDate) },
        { key: 'customer', header: 'Customer', render: (row) => row.customer },
        { key: 'net', header: 'Amount', numeric: true, render: (row) => formatMoney(row.netAmount) },
        { key: 'due', header: 'Outstanding', numeric: true, render: (row) => formatMoney(row.outstanding) },
        { key: 'status', header: 'Status', render: (row) => <StatusBadge tone={STATUS_BADGE[row.status].tone}>{STATUS_BADGE[row.status].label}</StatusBadge> },
      ]}
    />
  )
}

function invoiceColumns(errors: Record<string, string>, amounts: Array<string | null>): Array<LineColumn<InvoiceLineForm>> {
  return [
    { header: 'Challan', narrow: true, render: (line) => <span>{line.dcNumber || '—'}</span> },
    { header: 'Description', render: (line, index, set) => <CellInput label="Description" value={line.description} onChange={(description) => set({ description })} error={cellError(errors, 'lines', index, 'description')} /> },
    { header: 'HSN', render: (line, index, set) => <LookupCell label="HSN" kind="hsn" value={line.hsnId} onChange={(hsnId) => set({ hsnId })} error={cellError(errors, 'lines', index, 'hsnId')} /> },
    { header: 'Weight', narrow: true, numeric: true, render: (line, index, set) => <CellInput label="Weight" inputMode="decimal" value={line.weight} onChange={(weight) => set({ weight })} error={cellError(errors, 'lines', index, 'weight')} /> },
    { header: 'Rate', narrow: true, numeric: true, render: (line, index, set) => <CellInput label="Rate" inputMode="decimal" value={line.rate} onChange={(rate) => set({ rate })} error={cellError(errors, 'lines', index, 'rate')} /> },
    {
      header: 'Per',
      narrow: true,
      render: (line, _index, set) => (
        <NativeSelect aria-label="Per" value={line.per} onChange={(event) => set({ per: event.target.value as 'Kgs' | 'Pcs' })}>
          <NativeSelectOption value="Kgs">Kgs</NativeSelectOption>
          <NativeSelectOption value="Pcs">Pcs</NativeSelectOption>
        </NativeSelect>
      ),
    },
    { header: 'Amount', numeric: true, render: (_line, index) => <span className="text-right tabular-nums">{amounts[index] ? formatMoney(amounts[index]) : ''}</span> },
  ]
}

export function InvoiceFormPage() {
  const id = useRecordId()
  const [search] = useSearchParams()
  const editor = useEditor<InvoiceForm, Invoice>({ path: '/invoices', route: '/invoices', id, empty, fromServer, toPayload })
  const { form, patch, setForm, fieldErrors: errors, doc } = editor
  const client = useQueryClient()
  const [prefillWarnings, setPrefillWarnings] = useState<string[]>([])
  const [prefillError, setPrefillError] = useState<string | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState<unknown>(null)
  const started = useRef(false)

  const cancelled = doc?.status === 'cancelled'
  const figures = useMemo(() => calculateFigures(form.lines, { cgst: form.cgstPercent, sgst: form.sgstPercent, igst: form.igstPercent }), [form.lines, form.cgstPercent, form.sgstPercent, form.igstPercent])

  /** Loads the chosen challans' lines. Rates are left empty on purpose. */
  const fill = useCallback(async (dcIds: number[], customerContext?: { companyId: string; customerId: string }) => {
    setPrefillError(null)
    try {
      const result = await api.get<{ lines: Array<{ dcId: number; dcNumber: string; description: string; hsnId: number | null; weight: string; per: 'Kgs' | 'Pcs' }>; warnings: Array<{ message: string }> }>('/invoices/prefill', { ids: dcIds })
      setPrefillWarnings(result.warnings.map((warning) => warning.message))
      if (result.lines.length === 0) return
      const lines = result.lines.map((line) => ({ dcId: String(line.dcId), dcNumber: line.dcNumber, description: line.description, hsnId: idText(line.hsnId), weight: line.weight, rate: '', per: line.per }))
      setForm((current) => ({ ...current, ...(customerContext ?? {}), dcIds, lines }))
    } catch {
      setPrefillError('Could not load the challan lines. Try again.')
    }
  }, [setForm])

  // /invoices/new?dcIds=3,4 : start from those challans, taking company and customer from the first.
  useEffect(() => {
    const raw = search.get('dcIds')
    if (id !== undefined || !raw || started.current) return
    started.current = true
    const ids = raw.split(',').map(Number).filter((value) => Number.isInteger(value) && value > 0)
    if (ids.length === 0) return
    api.get<{ companyId: number; customerId: number }>(`/delivery-challans/${ids[0]}`)
      .then((dc) => fill(ids, { companyId: String(dc.companyId), customerId: String(dc.customerId) }))
      .catch(() => setPrefillError('Could not load that challan.'))
  }, [id, search, fill])

  const cancelInvoice = async () => {
    if (!doc) return
    setCancelling(true)
    setCancelError(null)
    try {
      const result = await api.post<Invoice>(`/invoices/${doc.id}/cancel`)
      editor.adopt(result)
      await client.invalidateQueries({ queryKey: ['page'] })
      setConfirmCancel(false)
    } catch (caught) {
      setCancelError(caught)
      setConfirmCancel(false)
    } finally {
      setCancelling(false)
    }
  }

  const text = (key: (typeof TEXT_FIELDS)[number], label: string) => <TextField label={label} value={form[key]} onChange={(value) => patch({ [key]: value })} error={errors[key]} />
  const warnings = [...prefillWarnings, ...(doc?.warnings.map((warning) => warning.message) ?? [])]
  const badge = doc ? STATUS_BADGE[doc.status] : null

  return (
    <>
      <EditorFrame
        title={editor.isNew ? 'New invoice' : `Invoice ${doc?.number ?? ''}`}
        backTo="/invoices"
        backLabel="Invoices"
        subject="Invoice"
        isNew={editor.isNew}
        loading={editor.loading}
        saving={editor.saving}
        saved={editor.saved}
        error={editor.error}
        readOnly={cancelled}
        readOnlyReason="This invoice is cancelled. It stays on record and cannot be edited."
        onSave={() => void editor.save()}
        warnings={warnings}
        actions={
          doc ? (
            <>
              <Button variant="outline" type="button" onClick={() => window.print()}>
                <Printer size={18} aria-hidden="true" /> Print
              </Button>
              {!cancelled ? (
                <Can I="cancel" a="Invoice">
                  <Button variant="destructive" type="button" onClick={() => setConfirmCancel(true)}>
                    Cancel invoice
                  </Button>
                </Can>
              ) : null}
            </>
          ) : null
        }
      >
        <ErrorNotice error={cancelError} />
        {doc && badge ? (
          <p className="mb-3">
            <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>{' '}
            {doc.status !== 'cancelled' ? <>Outstanding <strong className="text-right tabular-nums">{formatMoney(doc.outstanding)}</strong></> : null}
            {doc.receipts.length > 0 ? <> · Receipts: {doc.receipts.map((receipt) => <Link key={receipt.id} to={`/receipts/${receipt.id}`}>{receipt.number}{receipt.cancelled ? ' (cancelled)' : ''} </Link>)}</> : null}
          </p>
        ) : null}
        <Panel title="Details">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <DocHeader
              companyId={form.companyId}
              customerId={form.customerId}
              date={form.invoiceDate}
              dateLabel="Invoice date"
              dateKey="invoiceDate"
              errors={errors}
              companyLocked={!editor.isNew}
              onChange={(changes) => patch({ ...(changes.companyId !== undefined ? { companyId: changes.companyId } : {}), ...(changes.customerId !== undefined ? { customerId: changes.customerId } : {}), ...(changes.date !== undefined ? { invoiceDate: changes.date } : {}) })}
            />
            {text('paymentTerms', 'Payment terms')}
            {text('supplierRef', "Supplier's ref")}
            {text('otherReference', 'Other reference')}
            {text('buyerOrderNo', "Buyer's order no")}
            <DateField label="Buyer's order date" value={form.buyerDate} onChange={(buyerDate) => patch({ buyerDate })} error={errors.buyerDate} />
            {text('despatchDocNo', 'Despatch doc no')}
            <DateField label="Delivery note date" value={form.deliveryNoteDate} onChange={(deliveryNoteDate) => patch({ deliveryNoteDate })} error={errors.deliveryNoteDate} />
            {text('despatchedThrough', 'Despatched through')}
            {text('destination', 'Destination')}
          </div>
          <TextAreaField label="Delivery details" value={form.deliveryDetails} onChange={(deliveryDetails) => patch({ deliveryDetails })} error={errors.deliveryDetails} maxLength={1000} />
        </Panel>

        {editor.isNew ? (
          <Panel className="print:hidden">
            <LinkPicker
              title="Bill delivery challans"
              path="/delivery-challans"
              status="unbilled"
              companyId={form.companyId}
              customerId={form.customerId}
              selected={form.dcIds}
              known={[]}
              onChange={(dcIds) => patch({ dcIds })}
              onFill={(ids) => void fill(ids)}
              fillLabel="Copy lines from the selected challans"
            />
            {prefillError ? <p className="text-sm text-destructive" role="alert">{prefillError}</p> : null}
          </Panel>
        ) : null}

        <Panel>
          <LinesEditor<InvoiceLineForm> lines={form.lines} onChange={(lines) => patch({ lines })} newLine={emptyLine} errorPrefix="lines" fieldErrors={errors} columns={invoiceColumns(errors, figures.lineAmounts)} />
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <DecimalField label="CGST %" value={form.cgstPercent} onChange={(cgstPercent) => patch({ cgstPercent })} error={errors.cgstPercent} hint="With SGST, for sales inside the state" />
            <DecimalField label="SGST %" value={form.sgstPercent} onChange={(sgstPercent) => patch({ sgstPercent })} error={errors.sgstPercent} />
            <DecimalField label="IGST %" value={form.igstPercent} onChange={(igstPercent) => patch({ igstPercent })} error={errors.igstPercent} hint="Instead of CGST and SGST, for other states" />
          </div>
          {errors.taxes ?? errors.tax ? <p className="text-sm text-destructive" role="alert">{errors.taxes ?? errors.tax}</p> : null}
          <div className="mt-3 ml-auto grid max-w-sm gap-1.5 [&>div]:flex [&>div]:justify-between [&>div]:gap-4" aria-label="Invoice totals">
            <div><span>Total weight</span><span className="text-right tabular-nums">{formatWeight(figures.totalWeight)} kg</span></div>
            <div><span>Taxable amount</span><span className="text-right tabular-nums">{formatMoney(figures.totalAmount)}</span></div>
            {form.cgstPercent ? <div><span>CGST</span><span className="text-right tabular-nums">{formatMoney(figures.cgstAmount)}</span></div> : null}
            {form.sgstPercent ? <div><span>SGST</span><span className="text-right tabular-nums">{formatMoney(figures.sgstAmount)}</span></div> : null}
            {form.igstPercent ? <div><span>IGST</span><span className="text-right tabular-nums">{formatMoney(figures.igstAmount)}</span></div> : null}
            <div><span>Rounded off</span><span className="text-right tabular-nums">{formatMoney(figures.roundedOff)}</span></div>
            <div className="border-t-2 pt-1.5 font-extrabold"><span>Net amount</span><span className="text-right tabular-nums">{formatMoney(figures.netAmount)}</span></div>
          </div>
          <p className="mt-3"><strong>Amount in words:</strong> {amountInWords(figures.netAmount)}</p>
          <p className="text-muted-foreground print:hidden">Figures update as you type. The server recalculates everything when you save and its result is final.</p>
        </Panel>
      </EditorFrame>
      <ConfirmDialog
        open={confirmCancel}
        title="Cancel this invoice?"
        message="The invoice stays on record but no longer counts as billed or outstanding, and its challans can be billed again. This cannot be undone."
        confirmLabel="Cancel invoice"
        danger
        busy={cancelling}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => void cancelInvoice()}
      />
    </>
  )
}

