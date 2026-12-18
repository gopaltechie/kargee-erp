import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Can } from '../../auth/auth-context'
import { api } from '../../lib/api'
import { useEditor } from '../../data/useEditor'
import { formatDate, formatMoney, todayIso } from '../../lib/format'
import { formatScaled, parseScaled, sum } from '../../lib/money'
import { ConfirmDialog } from '../../ui/ConfirmDialog'
import { EditorFrame } from '../../ui/EditorFrame'
import { DateField, SelectField, TextAreaField, TextField } from '../../ui/Field'
import { ListPage } from '../../ui/ListPage'
import { ErrorNotice } from '../../ui/Notice'
import { idText, orNull, str } from '../shared'
import { DocHeader } from './parts'
import { useRecordId } from './useRecordId'
import { Button } from '@/components/ui/button'
import { Panel } from '@/ui/Panel'
import { Alert } from '@/components/ui/alert'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { StatusBadge } from '@/ui/StatusBadge'

type Mode = 'cash' | 'cheque' | 'online_transfer'

interface ReceiptLineRow {
  invoiceId: number
  invoiceNumber: string
  invoiceDate: string
  invoiceAmount: string
  receivedAmount: string
  debitCharges: string
}

interface Receipt {
  id: number
  number: string
  receiptDate: string
  companyId: number
  customerId: number
  customer: string
  paymentMode: Mode
  bank: string | null
  branch: string | null
  chequeNo: string | null
  chequeDate: string | null
  onlineTransferId: string | null
  remarks: string | null
  receivedAmount: string
  debitAmount: string
  totalAmount: string
  status: 'active' | 'cancelled'
  cancelledAt: string | null
  lines: ReceiptLineRow[]
}

interface OpenInvoice {
  invoiceId: number
  number: string
  invoiceDate: string
  invoiceAmount: string
  outstanding: string
  appliedByThisReceipt: string
}

interface AppliedForm {
  receivedAmount: string
  debitCharges: string
}

interface ReceiptForm {
  companyId: string
  customerId: string
  receiptDate: string
  paymentMode: Mode
  bank: string
  branch: string
  chequeNo: string
  chequeDate: string
  onlineTransferId: string
  remarks: string
  /** Keyed by invoice id. An invoice with no entry takes no money from this receipt. */
  applied: Record<number, AppliedForm>
  /** Invoices of the saved receipt, so they stay visible even when no longer open. */
  saved: ReceiptLineRow[]
}

const MODES: Array<{ value: Mode; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'online_transfer', label: 'Online transfer' },
]

const empty = (): ReceiptForm => ({ companyId: '', customerId: '', receiptDate: todayIso(), paymentMode: 'cash', bank: '', branch: '', chequeNo: '', chequeDate: '', onlineTransferId: '', remarks: '', applied: {}, saved: [] })

const fromServer = (receipt: Receipt): ReceiptForm => ({
  companyId: idText(receipt.companyId),
  customerId: idText(receipt.customerId),
  receiptDate: receipt.receiptDate,
  paymentMode: receipt.paymentMode,
  bank: str(receipt.bank),
  branch: str(receipt.branch),
  chequeNo: str(receipt.chequeNo),
  chequeDate: str(receipt.chequeDate),
  onlineTransferId: str(receipt.onlineTransferId),
  remarks: str(receipt.remarks),
  applied: Object.fromEntries(receipt.lines.map((line) => [line.invoiceId, { receivedAmount: str(line.receivedAmount), debitCharges: str(line.debitCharges) }])),
  saved: receipt.lines,
})

const toPayload = (form: ReceiptForm) => ({
  companyId: Number(form.companyId) || null,
  customerId: Number(form.customerId) || null,
  receiptDate: form.receiptDate,
  paymentMode: form.paymentMode,
  bank: form.paymentMode === 'cheque' ? orNull(form.bank) : null,
  branch: form.paymentMode === 'cheque' ? orNull(form.branch) : null,
  chequeNo: form.paymentMode === 'cheque' ? orNull(form.chequeNo) : null,
  chequeDate: form.paymentMode === 'cheque' ? orNull(form.chequeDate) : null,
  onlineTransferId: form.paymentMode === 'online_transfer' ? orNull(form.onlineTransferId) : null,
  remarks: orNull(form.remarks),
  lines: Object.entries(form.applied)
    .filter(([, entry]) => entry.receivedAmount.trim() !== '' || entry.debitCharges.trim() !== '')
    .map(([invoiceId, entry]) => ({ invoiceId: Number(invoiceId), receivedAmount: orNull(entry.receivedAmount), debitCharges: orNull(entry.debitCharges) })),
})

export function ReceiptList() {
  return (
    <ListPage<Receipt>
      title="Receipts"
      noun="receipt"
      path="/receipts"
      basePath="/receipts"
      subject="Receipt"
      openLabel={(row) => row.number}
      filters={{ company: true, customer: true, dates: true, status: [{ value: 'active', label: 'Active' }, { value: 'cancelled', label: 'Cancelled' }] }}
      columns={[
        { key: 'number', header: 'Number', render: (row) => row.number },
        { key: 'date', header: 'Date', render: (row) => formatDate(row.receiptDate) },
        { key: 'customer', header: 'Customer', render: (row) => row.customer },
        { key: 'mode', header: 'Mode', render: (row) => MODES.find((mode) => mode.value === row.paymentMode)?.label ?? row.paymentMode },
        { key: 'total', header: 'Amount', numeric: true, render: (row) => formatMoney(row.totalAmount) },
        { key: 'status', header: 'Status', render: (row) => <StatusBadge tone={row.status === 'active' ? 'ok' : 'danger'}>{row.status === 'active' ? 'Active' : 'Cancelled'}</StatusBadge> },
      ]}
    />
  )
}

const amountOrZero = (text: string): bigint => parseScaled(text, 2) ?? 0n

export function ReceiptFormPage() {
  const id = useRecordId()
  const editor = useEditor<ReceiptForm, Receipt>({ path: '/receipts', route: '/receipts', id, empty, fromServer, toPayload })
  const { form, patch, fieldErrors: errors, doc } = editor
  const client = useQueryClient()
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState<unknown>(null)

  const cancelled = doc?.status === 'cancelled'
  const ready = form.companyId !== '' && form.customerId !== ''
  const open = useQuery({
    queryKey: ['open-invoices', form.companyId, form.customerId, id],
    queryFn: ({ signal }) => api.get<OpenInvoice[]>('/receipts/open-invoices', { customerId: form.customerId, companyId: form.companyId, receiptId: id }, signal),
    enabled: ready,
  })

  const rows: OpenInvoice[] = useMemo(() => {
    const list = open.data ?? []
    const have = new Set(list.map((row) => row.invoiceId))
    const extra = form.saved
      .filter((line) => !have.has(line.invoiceId))
      .map((line) => ({ invoiceId: line.invoiceId, number: line.invoiceNumber, invoiceDate: line.invoiceDate, invoiceAmount: line.invoiceAmount, outstanding: '0.00', appliedByThisReceipt: formatScaled(amountOrZero(line.receivedAmount) + amountOrZero(line.debitCharges), 2) }))
    return [...extra, ...list]
  }, [open.data, form.saved])

  const setApplied = (invoiceId: number, entry: AppliedForm | null) => {
    const next = { ...form.applied }
    if (entry === null) delete next[invoiceId]
    else next[invoiceId] = entry
    patch({ applied: next })
  }

  const totals = useMemo(() => {
    const entries = Object.values(form.applied)
    const received = sum(entries.map((entry) => amountOrZero(entry.receivedAmount)))
    const debit = sum(entries.map((entry) => amountOrZero(entry.debitCharges)))
    return { received: formatScaled(received, 2), debit: formatScaled(debit, 2), total: formatScaled(received + debit, 2) }
  }, [form.applied])

  const cancelReceipt = async () => {
    if (!doc) return
    setCancelling(true)
    setCancelError(null)
    try {
      const result = await api.post<Receipt>(`/receipts/${doc.id}/cancel`)
      editor.adopt(result)
      await client.invalidateQueries({ queryKey: ['page'] })
      await client.invalidateQueries({ queryKey: ['open-invoices'] })
    } catch (caught) {
      setCancelError(caught)
    } finally {
      setCancelling(false)
      setConfirmCancel(false)
    }
  }

  const lineProblems = Object.entries(errors).filter(([field]) => field.startsWith('lines'))

  return (
    <>
      <EditorFrame
        title={editor.isNew ? 'New receipt' : `Receipt ${doc?.number ?? ''}`}
        backTo="/receipts"
        backLabel="Receipts"
        subject="Receipt"
        isNew={editor.isNew}
        loading={editor.loading}
        saving={editor.saving}
        saved={editor.saved}
        error={editor.error}
        readOnly={cancelled}
        readOnlyReason="This receipt is cancelled. Its amounts no longer count against any invoice."
        onSave={() => void editor.save()}
        actions={
          doc && !cancelled ? (
            <Can I="cancel" a="Receipt">
              <Button variant="destructive" type="button" onClick={() => setConfirmCancel(true)}>
                Cancel receipt
              </Button>
            </Can>
          ) : null
        }
      >
        <ErrorNotice error={cancelError} />
        <Panel title="Details">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <DocHeader
              companyId={form.companyId}
              customerId={form.customerId}
              date={form.receiptDate}
              dateLabel="Receipt date"
              dateKey="receiptDate"
              errors={errors}
              companyLocked={!editor.isNew}
              onChange={(changes) => patch({ ...(changes.companyId !== undefined ? { companyId: changes.companyId } : {}), ...(changes.customerId !== undefined ? { customerId: changes.customerId, applied: {} } : {}), ...(changes.date !== undefined ? { receiptDate: changes.date } : {}) })}
            />
            <SelectField label="Payment mode" value={form.paymentMode} onChange={(paymentMode) => patch({ paymentMode: paymentMode as Mode })} options={MODES} error={errors.paymentMode} required placeholder="Choose" />
            {form.paymentMode === 'cheque' ? (
              <>
                <TextField label="Bank" value={form.bank} onChange={(bank) => patch({ bank })} error={errors.bank} />
                <TextField label="Branch" value={form.branch} onChange={(branch) => patch({ branch })} error={errors.branch} />
                <TextField label="Cheque no" value={form.chequeNo} onChange={(chequeNo) => patch({ chequeNo })} error={errors.chequeNo} />
                <DateField label="Cheque date" value={form.chequeDate} onChange={(chequeDate) => patch({ chequeDate })} error={errors.chequeDate} />
              </>
            ) : null}
            {form.paymentMode === 'online_transfer' ? <TextField label="Transfer reference" value={form.onlineTransferId} onChange={(onlineTransferId) => patch({ onlineTransferId })} error={errors.onlineTransferId} hint="Helpful for matching the bank statement; not required" /> : null}
          </div>
          <TextAreaField label="Remarks" value={form.remarks} onChange={(remarks) => patch({ remarks })} error={errors.remarks} maxLength={1000} />
        </Panel>

        <Panel title="Invoices to settle">
          {!ready ? <p className="text-muted-foreground">Choose a company and customer to see their open invoices.</p> : open.isPending ? <p role="status">Loading…</p> : rows.length === 0 ? <p className="text-muted-foreground">This customer has no invoice with an outstanding balance.</p> : (
            <div className="rounded-lg border">
              <Table className="min-w-[40rem]">
                <TableHeader>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableHead scope="col"><span className="sr-only">Settle</span></TableHead>
                    <TableHead scope="col">Invoice</TableHead>
                    <TableHead scope="col">Date</TableHead>
                    <TableHead scope="col" className="text-right">Invoice amount</TableHead>
                    <TableHead scope="col" className="text-right">Outstanding</TableHead>
                    <TableHead scope="col" className="text-right">Received</TableHead>
                    <TableHead scope="col" className="text-right">Discount / adjustment</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => {
                    const entry = form.applied[row.invoiceId]
                    const ticked = entry !== undefined
                    const available = formatScaled(amountOrZero(row.outstanding), 2)
                    const over = ticked && amountOrZero(entry.receivedAmount) + amountOrZero(entry.debitCharges) > amountOrZero(row.outstanding)
                    return (
                      <TableRow key={row.invoiceId}>
                        <TableCell>
                          <Checkbox
                            aria-label={`Settle ${row.number}`}
                            checked={ticked}
                            onCheckedChange={(checked) => setApplied(row.invoiceId, checked === true ? { receivedAmount: available, debitCharges: '' } : null)}
                          />
                        </TableCell>
                        <TableCell><Link to={`/invoices/${row.invoiceId}`}>{row.number}</Link></TableCell>
                        <TableCell>{formatDate(row.invoiceDate)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatMoney(row.invoiceAmount)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatMoney(row.outstanding)}</TableCell>
                        <TableCell>
                          <Input className="min-w-28 text-right tabular-nums" aria-label={`Received for ${row.number}`} inputMode="decimal" disabled={!ticked} value={entry?.receivedAmount ?? ''} aria-invalid={over} onChange={(event) => setApplied(row.invoiceId, { receivedAmount: event.target.value, debitCharges: entry?.debitCharges ?? '' })} />
                        </TableCell>
                        <TableCell>
                          <Input className="min-w-28 text-right tabular-nums" aria-label={`Discount for ${row.number}`} inputMode="decimal" disabled={!ticked} value={entry?.debitCharges ?? ''} aria-invalid={over} onChange={(event) => setApplied(row.invoiceId, { receivedAmount: entry?.receivedAmount ?? '', debitCharges: event.target.value })} />
                          {over ? <span className="text-sm text-destructive" role="alert">More than the outstanding {formatMoney(row.outstanding)}</span> : null}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          {lineProblems.length > 0 ? (
            <Alert variant="destructive" className="mt-2">
              <ul className="list-disc pl-5">
                {lineProblems.map(([field, message]) => (
                  <li key={field}>{field === 'lines' ? message : `${field.replace(/^lines\.(\d+)\./, (_all, index: string) => `Line ${Number(index) + 1}: `)}${message}`}</li>
                ))}
              </ul>
            </Alert>
          ) : null}
          <div className="mt-3 ml-auto grid max-w-sm gap-1.5 [&>div]:flex [&>div]:justify-between [&>div]:gap-4" aria-label="Receipt totals">
            <div><span>Received</span><span className="text-right tabular-nums">{formatMoney(totals.received)}</span></div>
            <div><span>Discount / adjustment</span><span className="text-right tabular-nums">{formatMoney(totals.debit)}</span></div>
            <div className="border-t-2 pt-1.5 font-extrabold"><span>Total settled</span><span className="text-right tabular-nums">{formatMoney(totals.total)}</span></div>
          </div>
          <p className="text-muted-foreground">The outstanding balance comes from the server. A receipt can never settle more than an invoice's outstanding.</p>
        </Panel>
      </EditorFrame>
      <ConfirmDialog
        open={confirmCancel}
        title="Cancel this receipt?"
        message="The receipt stays on record, but its amounts are returned to the outstanding balance of each invoice. This cannot be undone."
        confirmLabel="Cancel receipt"
        danger
        busy={cancelling}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => void cancelReceipt()}
      />
    </>
  )
}
