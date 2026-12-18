import { EditorFrame } from '../../ui/EditorFrame'
import { CellInput, DecimalField, TextAreaField, TextField } from '../../ui/Field'
import { LinesEditor, type LineColumn } from '../../ui/LinesEditor'
import { cellError } from '../../ui/line-errors'
import { ListPage } from '../../ui/ListPage'
import { EntitySelect } from '../../ui/selects'
import { useEditor } from '../../data/useEditor'
import { formatDate, todayIso } from '../../lib/format'
import { orNull, str } from '../shared'
import { DocHeader } from './parts'
import { useRecordId } from './useRecordId'
import { Panel } from '@/ui/Panel'

const ROLL_FIELDS = ['rollTimeStart', 'rollTimeEnd', 'rollsPerMin', 'rollWt', 'defaultRpm', 'actualRpm', 'actualRevRoll', 'efficiency', 'hourlyProduction', 'knitRate', 'sampleCost'] as const
type RollKey = (typeof ROLL_FIELDS)[number]
type RollForm = Record<RollKey, string>

interface CostSheet {
  id: number
  number: string
  processDate: string
  companyId: number
  machineId: number
  machine: string
  customerId: number
  customer: string
  shift: string | null
  operatorName: string | null
  clothType: string | null
  gsm: string | null
  sampleCost: string | null
  remarks: string | null
  rolls: Array<Record<RollKey, string | null>>
}

interface SheetForm {
  companyId: string
  machineId: string
  customerId: string
  processDate: string
  shift: string
  operatorName: string
  clothType: string
  gsm: string
  sampleCost: string
  remarks: string
  rolls: RollForm[]
}

const emptyRoll = (): RollForm => Object.fromEntries(ROLL_FIELDS.map((key) => [key, ''])) as RollForm
const empty = (): SheetForm => ({ companyId: '', machineId: '', customerId: '', processDate: todayIso(), shift: '', operatorName: '', clothType: '', gsm: '', sampleCost: '', remarks: '', rolls: [emptyRoll()] })

const fromServer = (sheet: CostSheet): SheetForm => ({
  companyId: String(sheet.companyId),
  machineId: String(sheet.machineId),
  customerId: String(sheet.customerId),
  processDate: sheet.processDate,
  shift: str(sheet.shift),
  operatorName: str(sheet.operatorName),
  clothType: str(sheet.clothType),
  gsm: str(sheet.gsm),
  sampleCost: str(sheet.sampleCost),
  remarks: str(sheet.remarks),
  rolls: sheet.rolls.map((roll) => Object.fromEntries(ROLL_FIELDS.map((key) => [key, str(roll[key])])) as RollForm),
})

const toPayload = (form: SheetForm) => ({
  companyId: Number(form.companyId) || null,
  machineId: Number(form.machineId) || null,
  customerId: Number(form.customerId) || null,
  processDate: form.processDate,
  shift: orNull(form.shift),
  operatorName: orNull(form.operatorName),
  clothType: orNull(form.clothType),
  gsm: orNull(form.gsm),
  sampleCost: orNull(form.sampleCost),
  remarks: orNull(form.remarks),
  rolls: form.rolls.map((roll) => Object.fromEntries(ROLL_FIELDS.map((key) => [key, orNull(roll[key])]))),
})

export function CostSheetList() {
  return (
    <ListPage<CostSheet>
      title="Cost efficiency sheets"
      noun="cost sheet"
      path="/cost-efficiency"
      basePath="/cost-efficiency"
      subject="Costeff"
      deletable
      openLabel={(row) => row.number}
      filters={{ company: true, customer: true, dates: true }}
      columns={[
        { key: 'number', header: 'Number', render: (row) => row.number },
        { key: 'date', header: 'Date', render: (row) => formatDate(row.processDate) },
        { key: 'machine', header: 'Machine', render: (row) => row.machine },
        { key: 'customer', header: 'Customer', render: (row) => row.customer },
        { key: 'shift', header: 'Shift', render: (row) => row.shift ?? '' },
      ]}
    />
  )
}

const ROLL_HEADERS: Record<RollKey, string> = {
  rollTimeStart: 'Start (HH:MM)',
  rollTimeEnd: 'End (HH:MM)',
  rollsPerMin: 'Rolls/min',
  rollWt: 'Roll wt',
  defaultRpm: 'Default RPM',
  actualRpm: 'Actual RPM',
  actualRevRoll: 'Actual rev/roll',
  efficiency: 'Efficiency %',
  hourlyProduction: 'Hourly prod.',
  knitRate: 'Knit rate',
  sampleCost: 'Sample cost',
}

function rollColumns(errors: Record<string, string>): Array<LineColumn<RollForm>> {
  return ROLL_FIELDS.map((key) => ({
    header: ROLL_HEADERS[key],
    narrow: true,
    numeric: key !== 'rollTimeStart' && key !== 'rollTimeEnd',
    render: (roll, index, set) => (
      <CellInput
        label={ROLL_HEADERS[key]}
        value={roll[key]}
        inputMode={key === 'rollTimeStart' || key === 'rollTimeEnd' ? undefined : 'decimal'}
        maxLength={key === 'rollTimeStart' || key === 'rollTimeEnd' ? 5 : undefined}
        onChange={(value) => set({ [key]: value })}
        error={cellError(errors, 'rolls', index, key)}
      />
    ),
  }))
}

export function CostSheetFormPage() {
  const id = useRecordId()
  const editor = useEditor<SheetForm, CostSheet>({ path: '/cost-efficiency', route: '/cost-efficiency', id, empty, fromServer, toPayload })
  const { form, patch, fieldErrors: errors, doc } = editor
  return (
    <EditorFrame title={editor.isNew ? 'New cost efficiency sheet' : `Cost sheet ${doc?.number ?? ''}`} backTo="/cost-efficiency" backLabel="Cost sheets" subject="Costeff" isNew={editor.isNew} loading={editor.loading} saving={editor.saving} saved={editor.saved} error={editor.error} onSave={() => void editor.save()}>
      <Panel title="Details">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <DocHeader
            companyId={form.companyId}
            customerId={form.customerId}
            date={form.processDate}
            dateLabel="Process date"
            dateKey="processDate"
            errors={errors}
            companyLocked={!editor.isNew}
            onChange={(changes) => patch({ ...(changes.companyId !== undefined ? { companyId: changes.companyId } : {}), ...(changes.customerId !== undefined ? { customerId: changes.customerId } : {}), ...(changes.date !== undefined ? { processDate: changes.date } : {}) })}
          />
          <EntitySelect label="Machine" path="/machines" value={form.machineId} onChange={(machineId) => patch({ machineId })} error={errors.machineId} required />
          <TextField label="Shift" value={form.shift} onChange={(shift) => patch({ shift })} error={errors.shift} />
          <TextField label="Operator" value={form.operatorName} onChange={(operatorName) => patch({ operatorName })} error={errors.operatorName} />
          <TextField label="Cloth type" value={form.clothType} onChange={(clothType) => patch({ clothType })} error={errors.clothType} />
          <TextField label="GSM" value={form.gsm} onChange={(gsm) => patch({ gsm })} error={errors.gsm} />
          <DecimalField label="Sample cost" value={form.sampleCost} onChange={(sampleCost) => patch({ sampleCost })} error={errors.sampleCost} />
        </div>
        <TextAreaField label="Remarks" value={form.remarks} onChange={(remarks) => patch({ remarks })} error={errors.remarks} maxLength={1000} />
        <p className="text-muted-foreground">This sheet records a machine run. Every figure is typed; nothing is calculated.</p>
      </Panel>
      <Panel>
        <LinesEditor<RollForm> title="Rolls" lines={form.rolls} onChange={(rolls) => patch({ rolls })} newLine={emptyRoll} errorPrefix="rolls" fieldErrors={errors} columns={rollColumns(errors)} addLabel="Add roll" />
      </Panel>
    </EditorFrame>
  )
}
