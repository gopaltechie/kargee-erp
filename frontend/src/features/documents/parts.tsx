import { formatDate, formatWeight } from '../../lib/format'
import { DateField } from '../../ui/Field'
import { EntitySelect } from '../../ui/selects'
import { type Page, usePage } from '../../data/queries'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Group } from '@/ui/Group'

interface DocHeaderProps {
  companyId: string
  customerId: string
  date: string
  dateLabel: string
  onChange: (changes: { companyId?: string; customerId?: string; date?: string }) => void
  errors: Record<string, string>
  dateKey: string
  /** The company of a saved document cannot change: it owns the number. */
  companyLocked: boolean
  customerLocked?: boolean
}

/** Company, customer and date: the top of every sales document. */
export function DocHeader({ companyId, customerId, date, dateLabel, onChange, errors, dateKey, companyLocked, customerLocked }: DocHeaderProps) {
  return (
    <>
      <EntitySelect label="Company" path="/companies" value={companyId} onChange={(value) => onChange({ companyId: value })} error={errors.companyId} required disabled={companyLocked} />
      <EntitySelect label="Customer" path="/customers" value={customerId} onChange={(value) => onChange({ customerId: value })} error={errors.customerId} required disabled={customerLocked} />
      <DateField label={dateLabel} value={date} onChange={(value) => onChange({ date: value })} error={errors[dateKey]} required />
    </>
  )
}

interface LinkPickerProps {
  title: string
  /** List endpoint of the documents to link, such as `/quotes`. */
  path: string
  companyId: string
  customerId: string
  selected: number[]
  /** Known labels for ids that may be outside the first page of candidates. */
  known: Array<{ id: number; number: string }>
  onChange: (ids: number[]) => void
  /** Called with the chosen ids when the user asks to copy their lines into this document. */
  onFill?: (ids: number[]) => void
  fillLabel?: string
  status?: string
  disabled?: boolean
}

interface Candidate {
  id: number
  number: string
  totalWeight?: string | null
  [key: string]: unknown
}

const dateOf = (row: Candidate): string => {
  const value = row.quoteDate ?? row.supplyDate ?? row.grnDate ?? row.dcDate
  return typeof value === 'string' ? formatDate(value) : ''
}

/** Tick the earlier documents this one comes from. The customer's documents of the chosen company are offered. */
export function LinkPicker({ title, path, companyId, customerId, selected, known, onChange, onFill, fillLabel, status, disabled }: LinkPickerProps) {
  const ready = companyId !== '' && customerId !== ''
  const { data } = usePage<Candidate>(path, { companyId, customerId, status, pageSize: 100 }, ready)
  const rows: Candidate[] = ready ? ((data as Page<Candidate> | undefined)?.items ?? []) : []
  const have = new Set(rows.map((row) => row.id))
  const extra = known.filter((item) => !have.has(item.id)).map((item) => ({ id: item.id, number: item.number }) as Candidate)
  const all = [...extra, ...rows]

  const toggle = (id: number) => onChange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id])

  return (
    <Group legend={title} disabled={disabled} className="bg-card p-4">
      {!ready ? <p className="text-muted-foreground">Choose a company and customer to see their documents.</p> : all.length === 0 ? <p className="text-muted-foreground">None found for this customer.</p> : (
        <ul className="m-0 max-h-48 list-none overflow-y-auto p-0">
          {all.map((row) => (
            <li key={row.id}>
              <Label className="min-h-10 gap-2 font-normal">
                <Checkbox checked={selected.includes(row.id)} onCheckedChange={() => toggle(row.id)} />
                {row.number}
                {dateOf(row) ? <span className="text-muted-foreground"> · {dateOf(row)}</span> : null}
                {row.totalWeight ? <span className="text-muted-foreground"> · {formatWeight(row.totalWeight)} kg</span> : null}
              </Label>
            </li>
          ))}
        </ul>
      )}
      {onFill ? (
        <Button variant="outline" size="sm" type="button" className="mt-2" disabled={selected.length === 0} onClick={() => onFill(selected)}>
          {fillLabel ?? 'Fill lines from the selected'}
        </Button>
      ) : null}
    </Group>
  )
}
