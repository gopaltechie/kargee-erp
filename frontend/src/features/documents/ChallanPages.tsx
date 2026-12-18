import { useState } from 'react'
import { Link } from 'react-router'
import { EditorFrame } from '../../ui/EditorFrame'
import { CellInput, TextAreaField, TextField } from '../../ui/Field'
import { LinesEditor, type LineColumn } from '../../ui/LinesEditor'
import { cellError } from '../../ui/line-errors'
import { ListPage } from '../../ui/ListPage'
import { LookupCell, LookupSelect } from '../../ui/selects'
import { api } from '../../lib/api'
import { useEditor } from '../../data/useEditor'
import { formatDate, formatWeight, todayIso } from '../../lib/format'
import { idOrNull, idText, intOrNull, orNull, str } from '../shared'
import { DocHeader, LinkPicker } from './parts'
import { useRecordId } from './useRecordId'
import { Button } from '@/components/ui/button'
import { Panel } from '@/ui/Panel'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { StatusBadge } from '@/ui/StatusBadge'

type LineType = 'fabric' | 'yarn' | 'sample'

interface DcLineRow {
  lineType: LineType
  particularsId: number | null
  countId: number | null
  diaId: number | null
  gsmId: number | null
  rolls: number | null
  weight: string
}

interface Challan {
  id: number
  number: string
  dcDate: string
  companyId: number
  customerId: number
  customer: string
  styleId: number | null
  preparedById: number | null
  remarks: string | null
  deliveredThrough: string | null
  totalRolls: number
  totalWeight: string
  billed: boolean
  grns: Array<{ id: number; number: string }>
  contracts: Array<{ id: number; number: string }>
  invoices: Array<{ id: number; number: string; cancelled: boolean }>
  lines: DcLineRow[]
}

interface DcLineForm {
  lineType: LineType
  particularsId: string
  countId: string
  diaId: string
  gsmId: string
  rolls: string
  weight: string
}

interface ChallanForm {
  companyId: string
  customerId: string
  styleId: string
  preparedById: string
  dcDate: string
  remarks: string
  deliveredThrough: string
  grnIds: number[]
  grnLabels: Array<{ id: number; number: string }>
  contractIds: number[]
  contractLabels: Array<{ id: number; number: string }>
  lines: DcLineForm[]
}

const emptyLine = (): DcLineForm => ({ lineType: 'fabric', particularsId: '', countId: '', diaId: '', gsmId: '', rolls: '', weight: '' })
const empty = (): ChallanForm => ({ companyId: '', customerId: '', styleId: '', preparedById: '', dcDate: todayIso(), remarks: '', deliveredThrough: '', grnIds: [], grnLabels: [], contractIds: [], contractLabels: [], lines: [emptyLine()] })

const fromServer = (dc: Challan): ChallanForm => ({
  companyId: idText(dc.companyId),
  customerId: idText(dc.customerId),
  styleId: idText(dc.styleId),
  preparedById: idText(dc.preparedById),
  dcDate: dc.dcDate,
  remarks: str(dc.remarks),
  deliveredThrough: str(dc.deliveredThrough),
  grnIds: dc.grns.map((grn) => grn.id),
  grnLabels: dc.grns,
  contractIds: dc.contracts.map((contract) => contract.id),
  contractLabels: dc.contracts,
  lines: dc.lines.map((line) => ({
    lineType: line.lineType,
    particularsId: idText(line.particularsId),
    countId: idText(line.countId),
    diaId: idText(line.diaId),
    gsmId: idText(line.gsmId),
    rolls: str(line.rolls),
    weight: str(line.weight),
  })),
})

const toPayload = (form: ChallanForm) => ({
  companyId: Number(form.companyId) || null,
  customerId: Number(form.customerId) || null,
  styleId: idOrNull(form.styleId),
  preparedById: idOrNull(form.preparedById),
  dcDate: form.dcDate,
  remarks: orNull(form.remarks),
  deliveredThrough: orNull(form.deliveredThrough),
  grnIds: form.grnIds,
  contractIds: form.contractIds,
  lines: form.lines.map((line) => ({
    lineType: line.lineType,
    particularsId: idOrNull(line.particularsId),
    countId: idOrNull(line.countId),
    diaId: idOrNull(line.diaId),
    gsmId: idOrNull(line.gsmId),
    rolls: intOrNull(line.rolls),
    weight: line.weight.trim(),
  })),
})

const TYPE_LABEL: Record<LineType, string> = { fabric: 'Fabric', yarn: 'Yarn', sample: 'Sample' }

export function ChallanList() {
  return (
    <ListPage<Challan>
      title="Delivery challans"
      noun="challan"
      path="/delivery-challans"
      basePath="/challans"
      subject="Dc"
      deletable
      openLabel={(row) => row.number}
      filters={{ company: true, customer: true, dates: true, status: [{ value: 'unbilled', label: 'Not billed' }, { value: 'billed', label: 'Billed' }] }}
      columns={[
        { key: 'number', header: 'Number', render: (row) => row.number },
        { key: 'date', header: 'Date', render: (row) => formatDate(row.dcDate) },
        { key: 'customer', header: 'Customer', render: (row) => row.customer },
        { key: 'rolls', header: 'Rolls', numeric: true, render: (row) => row.totalRolls },
        { key: 'weight', header: 'Weight (kg)', numeric: true, render: (row) => formatWeight(row.totalWeight) },
        { key: 'billed', header: 'Billing', render: (row) => <StatusBadge tone={row.billed ? 'ok' : 'warn'}>{row.billed ? 'Billed' : 'Not billed'}</StatusBadge> },
      ]}
    />
  )
}

function challanColumns(errors: Record<string, string>): Array<LineColumn<DcLineForm>> {
  const lookup = (key: 'particularsId' | 'countId' | 'diaId' | 'gsmId', kind: 'particulars' | 'count' | 'dia' | 'gsm', header: string): LineColumn<DcLineForm> => ({
    header,
    render: (line, index, set) => <LookupCell label={header} kind={kind} value={line[key]} onChange={(value) => set({ [key]: value })} error={cellError(errors, 'lines', index, key)} />,
  })
  return [
    {
      header: 'Type',
      render: (line, index, set) => (
        <>
          <NativeSelect aria-label="Line type" value={line.lineType} onChange={(event) => set({ lineType: event.target.value as LineType })} aria-invalid={Boolean(cellError(errors, 'lines', index, 'lineType'))}>
            {(Object.keys(TYPE_LABEL) as LineType[]).map((type) => (
              <NativeSelectOption key={type} value={type}>{TYPE_LABEL[type]}</NativeSelectOption>
            ))}
          </NativeSelect>
        </>
      ),
    },
    lookup('particularsId', 'particulars', 'Particulars'),
    lookup('countId', 'count', 'Count'),
    lookup('diaId', 'dia', 'Dia'),
    lookup('gsmId', 'gsm', 'GSM'),
    { header: 'Rolls', narrow: true, numeric: true, render: (line, index, set) => <CellInput label="Rolls" inputMode="numeric" value={line.rolls} onChange={(rolls) => set({ rolls })} error={cellError(errors, 'lines', index, 'rolls')} /> },
    { header: 'Weight (kg)', narrow: true, numeric: true, render: (line, index, set) => <CellInput label="Weight" inputMode="decimal" value={line.weight} onChange={(weight) => set({ weight })} error={cellError(errors, 'lines', index, 'weight')} /> },
  ]
}

export function ChallanFormPage() {
  const id = useRecordId()
  const editor = useEditor<ChallanForm, Challan>({ path: '/delivery-challans', route: '/challans', id, empty, fromServer, toPayload })
  const { form, patch, fieldErrors: errors } = editor
  const [fillError, setFillError] = useState<string | null>(null)

  const fill = async (ids: number[]) => {
    setFillError(null)
    try {
      const result = await api.get<{ lines: Array<{ lineType: LineType; countId: number }> }>('/delivery-challans/prefill', { ids })
      if (result.lines.length > 0) patch({ lines: result.lines.map((line) => ({ ...emptyLine(), lineType: line.lineType, countId: String(line.countId) })) })
    } catch {
      setFillError('Could not load the GRN lines. Try again.')
    }
  }

  const doc = editor.doc
  return (
    <EditorFrame
      title={editor.isNew ? 'New delivery challan' : `Delivery challan ${doc?.number ?? ''}`}
      backTo="/challans"
      backLabel="Delivery challans"
      subject="Dc"
      isNew={editor.isNew}
      loading={editor.loading}
      saving={editor.saving}
      saved={editor.saved}
      error={editor.error}
      onSave={() => void editor.save()}
      actions={doc && !doc.billed ? <Button asChild variant="outline"><Link to={`/invoices/new?dcIds=${doc.id}`}>Create invoice</Link></Button> : null}
    >
      <Panel title="Details">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <DocHeader
            companyId={form.companyId}
            customerId={form.customerId}
            date={form.dcDate}
            dateLabel="DC date"
            dateKey="dcDate"
            errors={errors}
            companyLocked={!editor.isNew}
            onChange={(changes) => patch({ ...(changes.companyId !== undefined ? { companyId: changes.companyId } : {}), ...(changes.customerId !== undefined ? { customerId: changes.customerId } : {}), ...(changes.date !== undefined ? { dcDate: changes.date } : {}) })}
          />
          <LookupSelect label="Style" kind="style" value={form.styleId} onChange={(styleId) => patch({ styleId })} error={errors.styleId} />
          <LookupSelect label="Prepared by" kind="prepared_by" value={form.preparedById} onChange={(preparedById) => patch({ preparedById })} error={errors.preparedById} />
          <TextField label="Delivered through" value={form.deliveredThrough} onChange={(deliveredThrough) => patch({ deliveredThrough })} error={errors.deliveredThrough} />
        </div>
        <TextAreaField label="Remarks" value={form.remarks} onChange={(remarks) => patch({ remarks })} error={errors.remarks} maxLength={1000} />
        {doc ? (
          <p className="text-muted-foreground">
            Total {doc.totalRolls} rolls, {formatWeight(doc.totalWeight)} kg.{' '}
            {doc.invoices.length > 0 ? <>Invoices: {doc.invoices.map((invoice) => <Link key={invoice.id} to={`/invoices/${invoice.id}`}>{invoice.number}{invoice.cancelled ? ' (cancelled)' : ''} </Link>)}</> : 'Not billed yet.'}
          </p>
        ) : null}
      </Panel>
      <div className="my-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <LinkPicker title="GRNs delivered against" path="/grns" companyId={form.companyId} customerId={form.customerId} selected={form.grnIds} known={form.grnLabels} onChange={(grnIds) => patch({ grnIds })} onFill={(ids) => void fill(ids)} fillLabel="Start lines from the selected GRNs" />
        <LinkPicker title="Contracts" path="/contracts" companyId={form.companyId} customerId={form.customerId} selected={form.contractIds} known={form.contractLabels} onChange={(contractIds) => patch({ contractIds })} />
        {fillError ? <p className="text-sm text-destructive" role="alert">{fillError}</p> : null}
      </div>
      <Panel>
        <LinesEditor<DcLineForm> lines={form.lines} onChange={(lines) => patch({ lines })} newLine={emptyLine} errorPrefix="lines" fieldErrors={errors} columns={challanColumns(errors)} />
        <p className="mt-2 text-muted-foreground">Fabric and sample lines can be billed. Fabric and yarn lines appear on the tally statement.</p>
      </Panel>
    </EditorFrame>
  )
}
