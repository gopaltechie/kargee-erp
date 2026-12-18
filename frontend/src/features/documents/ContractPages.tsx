import { useState } from 'react'
import { EditorFrame } from '../../ui/EditorFrame'
import { DateField, DecimalField } from '../../ui/Field'
import { LinesEditor } from '../../ui/LinesEditor'
import { ListPage } from '../../ui/ListPage'
import { EntitySelect } from '../../ui/selects'
import { api } from '../../lib/api'
import { useEditor } from '../../data/useEditor'
import { formatDate, formatWeight, todayIso } from '../../lib/format'
import { idOrNull, idText, orNull, str } from '../shared'
import { DocHeader, LinkPicker } from './parts'
import { useRecordId } from './useRecordId'
import { emptyStyledLine, styledColumns, styledLineFromServer, styledLinePayload, type StyledLineForm, type StyledLineRow } from './StyledLines'
import { Panel } from '@/ui/Panel'

interface Contract {
  id: number
  number: string
  supplyDate: string
  companyId: number
  company: string
  customerId: number
  customer: string
  machineId: number | null
  machine: string | null
  startDate: string | null
  endDate: string | null
  weight: string | null
  totalWeight: string
  quotes: Array<{ id: number; number: string }>
  lines: StyledLineRow[]
}

interface ContractForm {
  companyId: string
  customerId: string
  machineId: string
  supplyDate: string
  startDate: string
  endDate: string
  weight: string
  quoteIds: number[]
  quoteLabels: Array<{ id: number; number: string }>
  lines: StyledLineForm[]
}

const empty = (): ContractForm => ({ companyId: '', customerId: '', machineId: '', supplyDate: todayIso(), startDate: '', endDate: '', weight: '', quoteIds: [], quoteLabels: [], lines: [emptyStyledLine()] })

const fromServer = (contract: Contract): ContractForm => ({
  companyId: idText(contract.companyId),
  customerId: idText(contract.customerId),
  machineId: idText(contract.machineId),
  supplyDate: contract.supplyDate,
  startDate: str(contract.startDate),
  endDate: str(contract.endDate),
  weight: str(contract.weight),
  quoteIds: contract.quotes.map((quote) => quote.id),
  quoteLabels: contract.quotes,
  lines: contract.lines.map(styledLineFromServer),
})

const toPayload = (form: ContractForm) => ({
  companyId: Number(form.companyId) || null,
  customerId: Number(form.customerId) || null,
  machineId: idOrNull(form.machineId),
  supplyDate: form.supplyDate,
  startDate: orNull(form.startDate),
  endDate: orNull(form.endDate),
  weight: orNull(form.weight),
  quoteIds: form.quoteIds,
  lines: form.lines.map((line) => styledLinePayload(line, true)),
})

export function ContractList() {
  return (
    <ListPage<Contract>
      title="Contracts"
      noun="contract"
      path="/contracts"
      basePath="/contracts"
      subject="Contract"
      deletable
      openLabel={(row) => row.number}
      filters={{ company: true, customer: true, dates: true }}
      columns={[
        { key: 'number', header: 'Number', render: (row) => row.number },
        { key: 'date', header: 'Supply date', render: (row) => formatDate(row.supplyDate) },
        { key: 'customer', header: 'Customer', render: (row) => row.customer },
        { key: 'machine', header: 'Machine', render: (row) => row.machine ?? '' },
        { key: 'weight', header: 'Weight (kg)', numeric: true, render: (row) => formatWeight(row.weight ?? row.totalWeight) },
      ]}
    />
  )
}

export function ContractFormPage() {
  const id = useRecordId()
  const editor = useEditor<ContractForm, Contract>({ path: '/contracts', route: '/contracts', id, empty, fromServer, toPayload })
  const { form, patch, fieldErrors: errors } = editor
  const [fillError, setFillError] = useState<string | null>(null)

  /** Copies the lines of the chosen quotes, rate becomes the starting final rate. */
  const fill = async (ids: number[]) => {
    setFillError(null)
    try {
      const result = await api.get<{ lines: StyledLineRow[] }>('/contracts/prefill', { ids })
      if (result.lines.length > 0) patch({ lines: result.lines.map(styledLineFromServer) })
    } catch {
      setFillError('Could not load the quote lines. Try again.')
    }
  }

  return (
    <EditorFrame
      title={editor.isNew ? 'New contract' : `Contract ${editor.doc?.number ?? ''}`}
      backTo="/contracts"
      backLabel="Contracts"
      subject="Contract"
      isNew={editor.isNew}
      loading={editor.loading}
      saving={editor.saving}
      saved={editor.saved}
      error={editor.error}
      onSave={() => void editor.save()}
    >
      <Panel title="Details">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <DocHeader
            companyId={form.companyId}
            customerId={form.customerId}
            date={form.supplyDate}
            dateLabel="Supply date"
            dateKey="supplyDate"
            errors={errors}
            companyLocked={!editor.isNew}
            onChange={(changes) => patch({ ...(changes.companyId !== undefined ? { companyId: changes.companyId } : {}), ...(changes.customerId !== undefined ? { customerId: changes.customerId } : {}), ...(changes.date !== undefined ? { supplyDate: changes.date } : {}) })}
          />
          <EntitySelect label="Machine" path="/machines" value={form.machineId} onChange={(machineId) => patch({ machineId })} error={errors.machineId} />
          <DateField label="Start date" value={form.startDate} onChange={(startDate) => patch({ startDate })} error={errors.startDate} />
          <DateField label="End date" value={form.endDate} onChange={(endDate) => patch({ endDate })} error={errors.endDate} />
          <DecimalField label="Agreed weight (kg)" value={form.weight} onChange={(weight) => patch({ weight })} error={errors.weight} hint="Typed, not added up from the lines" />
        </div>
      </Panel>
      <Panel>
        <LinkPicker
          title="Quotes this contract is based on"
          path="/quotes"
          companyId={form.companyId}
          customerId={form.customerId}
          selected={form.quoteIds}
          known={form.quoteLabels}
          onChange={(quoteIds) => patch({ quoteIds })}
          onFill={(ids) => void fill(ids)}
          fillLabel="Copy lines from the selected quotes"
        />
        {fillError ? <p className="text-sm text-destructive" role="alert">{fillError}</p> : null}
      </Panel>
      <Panel>
        <LinesEditor<StyledLineForm> lines={form.lines} onChange={(lines) => patch({ lines })} newLine={emptyStyledLine} errorPrefix="lines" fieldErrors={errors} columns={styledColumns(errors, true)} />
      </Panel>
    </EditorFrame>
  )
}
