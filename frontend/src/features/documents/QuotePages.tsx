import { Link } from 'react-router'
import { EditorFrame } from '../../ui/EditorFrame'
import { TextAreaField, TextField } from '../../ui/Field'
import { LinesEditor } from '../../ui/LinesEditor'
import { ListPage } from '../../ui/ListPage'
import { useEditor } from '../../data/useEditor'
import { formatDate, formatWeight, todayIso } from '../../lib/format'
import { idText, orNull, str } from '../shared'
import { DocHeader } from './parts'
import { useRecordId } from './useRecordId'
import { emptyStyledLine, styledColumns, styledLineFromServer, styledLinePayload, type StyledLineForm, type StyledLineRow } from './StyledLines'
import { Panel } from '@/ui/Panel'

interface Quote {
  id: number
  number: string
  quoteDate: string
  companyId: number
  company: string
  customerId: number
  customer: string
  approver: string | null
  approverPhone: string | null
  approverEmail: string | null
  note: string | null
  totalWeight: string
  lines: StyledLineRow[]
  usedByContracts?: Array<{ id: number; number: string }>
}

interface QuoteForm {
  companyId: string
  customerId: string
  quoteDate: string
  approver: string
  approverPhone: string
  approverEmail: string
  note: string
  lines: StyledLineForm[]
}

const empty = (): QuoteForm => ({ companyId: '', customerId: '', quoteDate: todayIso(), approver: '', approverPhone: '', approverEmail: '', note: '', lines: [emptyStyledLine()] })

const fromServer = (quote: Quote): QuoteForm => ({
  companyId: idText(quote.companyId),
  customerId: idText(quote.customerId),
  quoteDate: quote.quoteDate,
  approver: str(quote.approver),
  approverPhone: str(quote.approverPhone),
  approverEmail: str(quote.approverEmail),
  note: str(quote.note),
  lines: quote.lines.map(styledLineFromServer),
})

const toPayload = (form: QuoteForm) => ({
  companyId: Number(form.companyId) || null,
  customerId: Number(form.customerId) || null,
  quoteDate: form.quoteDate,
  approver: orNull(form.approver),
  approverPhone: orNull(form.approverPhone),
  approverEmail: orNull(form.approverEmail),
  note: orNull(form.note),
  lines: form.lines.map((line) => styledLinePayload(line, false)),
})

export function QuoteList() {
  return (
    <ListPage<Quote>
      title="Quotes"
      noun="quote"
      path="/quotes"
      basePath="/quotes"
      subject="Quote"
      deletable
      openLabel={(row) => row.number}
      filters={{ company: true, customer: true, dates: true }}
      columns={[
        { key: 'number', header: 'Number', render: (row) => row.number },
        { key: 'date', header: 'Date', render: (row) => formatDate(row.quoteDate) },
        { key: 'customer', header: 'Customer', render: (row) => row.customer },
        { key: 'weight', header: 'Weight (kg)', numeric: true, render: (row) => formatWeight(row.totalWeight) },
      ]}
    />
  )
}

export function QuoteFormPage() {
  const id = useRecordId()
  const editor = useEditor<QuoteForm, Quote>({ path: '/quotes', route: '/quotes', id, empty, fromServer, toPayload })
  const { form, patch, fieldErrors: errors } = editor
  return (
    <EditorFrame
      title={editor.isNew ? 'New quote' : `Quote ${editor.doc?.number ?? ''}`}
      backTo="/quotes"
      backLabel="Quotes"
      subject="Quote"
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
            date={form.quoteDate}
            dateLabel="Quote date"
            dateKey="quoteDate"
            errors={errors}
            companyLocked={!editor.isNew}
            onChange={(changes) => patch({ ...(changes.companyId !== undefined ? { companyId: changes.companyId } : {}), ...(changes.customerId !== undefined ? { customerId: changes.customerId } : {}), ...(changes.date !== undefined ? { quoteDate: changes.date } : {}) })}
          />
          <TextField label="Approver" value={form.approver} onChange={(approver) => patch({ approver })} error={errors.approver} />
          <TextField label="Approver phone" value={form.approverPhone} onChange={(approverPhone) => patch({ approverPhone })} error={errors.approverPhone} type="tel" />
          <TextField label="Approver email" value={form.approverEmail} onChange={(approverEmail) => patch({ approverEmail })} error={errors.approverEmail} type="email" />
        </div>
        <TextAreaField label="Note" value={form.note} onChange={(note) => patch({ note })} error={errors.note} maxLength={2000} />
        {editor.doc?.number ? <p className="text-muted-foreground">Number {editor.doc.number}, assigned when the quote was saved.</p> : <p className="text-muted-foreground">The number is assigned when you save.</p>}
        {editor.doc?.usedByContracts && editor.doc.usedByContracts.length > 0 ? (
          <p>Used by contracts: {editor.doc.usedByContracts.map((contract) => <Link key={contract.id} to={`/contracts/${contract.id}`}>{contract.number} </Link>)}</p>
        ) : null}
      </Panel>
      <Panel>
        <LinesEditor<StyledLineForm> lines={form.lines} onChange={(lines) => patch({ lines })} newLine={emptyStyledLine} errorPrefix="lines" fieldErrors={errors} columns={styledColumns(errors, false)} />
        <p className="mt-2 text-muted-foreground">Sample lines carry no weight or rate and are left out of the total.</p>
      </Panel>
    </EditorFrame>
  )
}
