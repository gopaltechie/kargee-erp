import { CellInput, CheckField } from '../../ui/Field'
import { type LineColumn } from '../../ui/LinesEditor'
import { cellError } from '../../ui/line-errors'
import { LookupCell } from '../../ui/selects'
import { idOrNull, idText, orNull, str } from '../shared'

/** A line of a quote or contract as the form holds it: ids and numbers are text. */
export interface StyledLineForm {
  styleId: string
  countId: string
  diaId: string
  gsmId: string
  isSample: boolean
  weight: string
  rate: string
  finalRate: string
}

export interface StyledLineRow {
  styleId: number
  countId: number | null
  diaId: number | null
  gsmId: number | null
  isSample: boolean
  weight: string | null
  rate: string | null
  finalRate?: string | null
}

export const emptyStyledLine = (): StyledLineForm => ({ styleId: '', countId: '', diaId: '', gsmId: '', isSample: false, weight: '', rate: '', finalRate: '' })

export const styledLineFromServer = (line: StyledLineRow): StyledLineForm => ({
  styleId: idText(line.styleId),
  countId: idText(line.countId),
  diaId: idText(line.diaId),
  gsmId: idText(line.gsmId),
  isSample: line.isSample,
  weight: str(line.weight),
  rate: str(line.rate),
  finalRate: str(line.finalRate),
})

/** A sample line carries no weight or rate. */
export const styledLinePayload = (line: StyledLineForm, withFinalRate: boolean) => ({
  styleId: idOrNull(line.styleId),
  countId: idOrNull(line.countId),
  diaId: idOrNull(line.diaId),
  gsmId: idOrNull(line.gsmId),
  isSample: line.isSample,
  weight: line.isSample ? null : orNull(line.weight),
  rate: line.isSample ? null : orNull(line.rate),
  ...(withFinalRate ? { finalRate: line.isSample ? null : orNull(line.finalRate) } : {}),
})

export function styledColumns(errors: Record<string, string>, withFinalRate: boolean): Array<LineColumn<StyledLineForm>> {
  const lookup = (key: 'styleId' | 'countId' | 'diaId' | 'gsmId', kind: 'style' | 'count' | 'dia' | 'gsm', label: string): LineColumn<StyledLineForm> => ({
    header: label,
    render: (line, index, set) => <LookupCell label={label} kind={kind} value={line[key]} onChange={(value) => set({ [key]: value })} error={cellError(errors, 'lines', index, key)} />,
  })
  const columns: Array<LineColumn<StyledLineForm>> = [
    lookup('styleId', 'style', 'Style'),
    lookup('countId', 'count', 'Count'),
    lookup('diaId', 'dia', 'Dia'),
    lookup('gsmId', 'gsm', 'GSM'),
    {
      header: 'Sample',
      narrow: true,
      render: (line, _index, set) => <CheckField label="Sample" checked={line.isSample} onChange={(isSample) => set({ isSample })} />,
    },
    {
      header: 'Weight (kg)',
      narrow: true,
      numeric: true,
      render: (line, index, set) => <CellInput label="Weight" inputMode="decimal" disabled={line.isSample} value={line.weight} onChange={(weight) => set({ weight })} error={cellError(errors, 'lines', index, 'weight')} />,
    },
    {
      header: withFinalRate ? 'Quoted rate' : 'Rate',
      narrow: true,
      numeric: true,
      render: (line, index, set) => <CellInput label="Rate" inputMode="decimal" disabled={line.isSample} value={line.rate} onChange={(rate) => set({ rate })} error={cellError(errors, 'lines', index, 'rate')} />,
    },
  ]
  if (withFinalRate) {
    columns.push({
      header: 'Final rate',
      narrow: true,
      numeric: true,
      render: (line, index, set) => <CellInput label="Final rate" inputMode="decimal" disabled={line.isSample} value={line.finalRate} onChange={(finalRate) => set({ finalRate })} error={cellError(errors, 'lines', index, 'finalRate')} />,
    })
  }
  return columns
}
