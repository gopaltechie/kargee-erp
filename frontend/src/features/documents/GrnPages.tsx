import { useState } from 'react'
import { EditorFrame } from '../../ui/EditorFrame'
import { CellInput, DateField, TextAreaField, TextField } from '../../ui/Field'
import { LinesEditor, type LineColumn } from '../../ui/LinesEditor'
import { cellError } from '../../ui/line-errors'
import { ListPage } from '../../ui/ListPage'
import { LookupCell, LookupSelect } from '../../ui/selects'
import { api } from '../../lib/api'
import { useEditor } from '../../data/useEditor'
import { formatDate, formatWeight, todayIso } from '../../lib/format'
import { totalOf } from '../../lib/money'
import { idOrNull, idText, intOrNull, orNull, str } from '../shared'
import { DocHeader, LinkPicker } from './parts'
import { useRecordId } from './useRecordId'
import { Panel } from '@/ui/Panel'

interface GrnLineRow {
  countId: number
  colorId: number | null
  lotNo: string | null
  cones: number | null
  bags: number | null
  grossWt: string | null
  coneWt: string | null
  netWt: string
  dcWt: string | null
  excess: string | null
  shortage: string | null
}

interface Grn {
  id: number
  number: string
  grnDate: string
  companyId: number
  customerId: number
  customer: string
  styleId: number | null
  style: string | null
  partyDcNo: string | null
  partyDcDate: string | null
  remarks: string | null
  totalWeight: string
  contracts: Array<{ id: number; number: string }>
  lines: GrnLineRow[]
}

interface GrnLineForm {
  countId: string
  colorId: string
  lotNo: string
  cones: string
  bags: string
  grossWt: string
  coneWt: string
  netWt: string
  dcWt: string
  excess: string
  shortage: string
}

interface GrnForm {
  companyId: string
  customerId: string
  styleId: string
  grnDate: string
  partyDcNo: string
  partyDcDate: string
  remarks: string
  contractIds: number[]
  contractLabels: Array<{ id: number; number: string }>
  lines: GrnLineForm[]
}

const emptyLine = (): GrnLineForm => ({ countId: '', colorId: '', lotNo: '', cones: '', bags: '', grossWt: '', coneWt: '', netWt: '', dcWt: '', excess: '', shortage: '' })
const empty = (): GrnForm => ({ companyId: '', customerId: '', styleId: '', grnDate: todayIso(), partyDcNo: '', partyDcDate: '', remarks: '', contractIds: [], contractLabels: [], lines: [emptyLine()] })

const lineFromServer = (line: GrnLineRow): GrnLineForm => ({
  countId: idText(line.countId), colorId: idText(line.colorId), lotNo: str(line.lotNo), cones: str(line.cones), bags: str(line.bags),
  grossWt: str(line.grossWt), coneWt: str(line.coneWt), netWt: str(line.netWt), dcWt: str(line.dcWt), excess: str(line.excess), shortage: str(line.shortage),
})

const fromServer = (grn: Grn): GrnForm => ({
  companyId: idText(grn.companyId),
  customerId: idText(grn.customerId),
  styleId: idText(grn.styleId),
  grnDate: grn.grnDate,
  partyDcNo: str(grn.partyDcNo),
  partyDcDate: str(grn.partyDcDate),
  remarks: str(grn.remarks),
  contractIds: grn.contracts.map((contract) => contract.id),
  contractLabels: grn.contracts,
  lines: grn.lines.map(lineFromServer),
})

const toPayload = (form: GrnForm) => ({
  companyId: Number(form.companyId) || null,
  customerId: Number(form.customerId) || null,
  styleId: idOrNull(form.styleId),
  grnDate: form.grnDate,
  partyDcNo: orNull(form.partyDcNo),
  partyDcDate: orNull(form.partyDcDate),
  remarks: orNull(form.remarks),
  contractIds: form.contractIds,
  lines: form.lines.map((line) => ({
    countId: idOrNull(line.countId),
    colorId: idOrNull(line.colorId),
    lotNo: orNull(line.lotNo),
    cones: intOrNull(line.cones),
    bags: intOrNull(line.bags),
    grossWt: orNull(line.grossWt),
    coneWt: orNull(line.coneWt),
    netWt: line.netWt.trim(),
    dcWt: orNull(line.dcWt),
    excess: orNull(line.excess),
    shortage: orNull(line.shortage),
  })),
})

export function GrnList() {
  return (
    <ListPage<Grn>
      title="GRNs"
      noun="GRN"
      path="/grns"
      basePath="/grns"
      subject="Grn"
      deletable
      openLabel={(row) => row.number}
      filters={{ company: true, customer: true, dates: true }}
      columns={[
        { key: 'number', header: 'Number', render: (row) => row.number },
        { key: 'date', header: 'Date', render: (row) => formatDate(row.grnDate) },
        { key: 'customer', header: 'Customer', render: (row) => row.customer },
        { key: 'dc', header: 'Party DC', render: (row) => row.partyDcNo ?? '' },
        { key: 'weight', header: 'Net weight (kg)', numeric: true, render: (row) => formatWeight(row.totalWeight) },
      ]}
    />
  )
}

function grnColumns(errors: Record<string, string>): Array<LineColumn<GrnLineForm>> {
  const text = (key: keyof GrnLineForm, header: string, extra: { numeric?: boolean; decimal?: boolean } = {}): LineColumn<GrnLineForm> => ({
    header,
    narrow: true,
    numeric: extra.numeric,
    render: (line, index, set) => (
      <CellInput label={header} value={line[key]} inputMode={extra.decimal ? 'decimal' : undefined} onChange={(value) => set({ [key]: value })} error={cellError(errors, 'lines', index, key)} />
    ),
  })
  return [
    { header: 'Count', render: (line, index, set) => <LookupCell label="Count" kind="count" value={line.countId} onChange={(countId) => set({ countId })} error={cellError(errors, 'lines', index, 'countId')} /> },
    { header: 'Colour', render: (line, index, set) => <LookupCell label="Colour" kind="color" value={line.colorId} onChange={(colorId) => set({ colorId })} error={cellError(errors, 'lines', index, 'colorId')} /> },
    text('lotNo', 'Lot no'),
    text('cones', 'Cones', { numeric: true }),
    text('bags', 'Bags', { numeric: true }),
    text('grossWt', 'Gross wt', { numeric: true, decimal: true }),
    text('coneWt', 'Cone wt', { numeric: true, decimal: true }),
    text('netWt', 'Net wt (kg)', { numeric: true, decimal: true }),
    text('dcWt', 'DC wt', { numeric: true, decimal: true }),
    text('excess', 'Excess', { numeric: true, decimal: true }),
    text('shortage', 'Shortage', { numeric: true, decimal: true }),
  ]
}

export function GrnFormPage() {
  const id = useRecordId()
  const editor = useEditor<GrnForm, Grn>({ path: '/grns', route: '/grns', id, empty, fromServer, toPayload })
  const { form, patch, fieldErrors: errors } = editor
  const [fillError, setFillError] = useState<string | null>(null)

  const fill = async (ids: number[]) => {
    setFillError(null)
    try {
      const result = await api.get<{ lines: Array<{ countId: number }> }>('/grns/prefill', { ids })
      if (result.lines.length > 0) patch({ lines: result.lines.map((line) => ({ ...emptyLine(), countId: String(line.countId) })) })
    } catch {
      setFillError('Could not load the contract lines. Try again.')
    }
  }

  const total = totalOf(form.lines.map((line) => line.netWt.trim()).filter((value) => /^\d+(\.\d+)?$/.test(value)), 3)

  return (
    <EditorFrame title={editor.isNew ? 'New GRN' : `GRN ${editor.doc?.number ?? ''}`} backTo="/grns" backLabel="GRNs" subject="Grn" isNew={editor.isNew} loading={editor.loading} saving={editor.saving} saved={editor.saved} error={editor.error} onSave={() => void editor.save()}>
      <Panel title="Details">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <DocHeader
            companyId={form.companyId}
            customerId={form.customerId}
            date={form.grnDate}
            dateLabel="GRN date"
            dateKey="grnDate"
            errors={errors}
            companyLocked={!editor.isNew}
            onChange={(changes) => patch({ ...(changes.companyId !== undefined ? { companyId: changes.companyId } : {}), ...(changes.customerId !== undefined ? { customerId: changes.customerId } : {}), ...(changes.date !== undefined ? { grnDate: changes.date } : {}) })}
          />
          <LookupSelect label="Style" kind="style" value={form.styleId} onChange={(styleId) => patch({ styleId })} error={errors.styleId} />
          <TextField label="Customer's DC no" value={form.partyDcNo} onChange={(partyDcNo) => patch({ partyDcNo })} error={errors.partyDcNo} />
          <DateField label="Customer's DC date" value={form.partyDcDate} onChange={(partyDcDate) => patch({ partyDcDate })} error={errors.partyDcDate} />
        </div>
        <TextAreaField label="Remarks" value={form.remarks} onChange={(remarks) => patch({ remarks })} error={errors.remarks} maxLength={1000} />
      </Panel>
      <Panel>
        <LinkPicker
          title="Contracts this yarn is received against"
          path="/contracts"
          companyId={form.companyId}
          customerId={form.customerId}
          selected={form.contractIds}
          known={form.contractLabels}
          onChange={(contractIds) => patch({ contractIds })}
          onFill={(ids) => void fill(ids)}
          fillLabel="Start lines from the selected contracts"
        />
        {fillError ? <p className="text-sm text-destructive" role="alert">{fillError}</p> : null}
      </Panel>
      <Panel>
        <LinesEditor<GrnLineForm> lines={form.lines} onChange={(lines) => patch({ lines })} newLine={emptyLine} errorPrefix="lines" fieldErrors={errors} columns={grnColumns(errors)} />
        <div className="mt-3 ml-auto grid max-w-sm gap-1.5 [&>div]:flex [&>div]:justify-between [&>div]:gap-4"><div className="border-t-2 pt-1.5 font-extrabold"><span>Total net weight</span><span className="text-right tabular-nums">{formatWeight(total)} kg</span></div></div>
      </Panel>
    </EditorFrame>
  )
}
