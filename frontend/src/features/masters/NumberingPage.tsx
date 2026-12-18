import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Can } from '../../auth/auth-context'
import { api, ApiError } from '../../lib/api'
import { formatDate } from '../../lib/format'
import { ErrorNotice, Notice } from '../../ui/Notice'
import { CheckField, TextField } from '../../ui/Field'
import { EntitySelect } from '../../ui/selects'

type DocType = 'quote' | 'contract' | 'grn' | 'dc' | 'invoice' | 'receipt' | 'po' | 'costeff'

interface Series {
  docType: DocType
  prefix: string
  suffix: string
  digits: number
  restartYearly: boolean
  startValue: number
  nextValue: number
  preview: string
  fiscalYear: number
}

interface LogEntry {
  id: number
  docType: DocType
  action: 'settings' | 'reset'
  period: number | null
  oldValues: Record<string, unknown>
  newValues: Record<string, unknown>
  reason: string
  changedBy: string
  changedAt: string
}

const LABELS: Record<DocType, string> = {
  quote: 'Quote',
  contract: 'Contract',
  grn: 'GRN',
  dc: 'Delivery challan',
  invoice: 'Invoice (GST)',
  receipt: 'Receipt',
  po: 'Purchase order',
  costeff: 'Cost efficiency',
}

/** Per company and document type: prefix, suffix, digits, restart each fiscal year, and "set next number". */
export function NumberingPage() {
  const [companyId, setCompanyId] = useState('')
  const series = useQuery({
    queryKey: ['numbering', companyId],
    queryFn: ({ signal }) => api.get<Series[]>('/numbering', { companyId }, signal),
    enabled: companyId !== '',
  })
  const log = useQuery({
    queryKey: ['numbering-log', companyId],
    queryFn: ({ signal }) => api.get<LogEntry[]>('/numbering/log', { companyId }, signal),
    enabled: companyId !== '',
  })

  return (
    <>
      <div className="page-head">
        <h1>Numbering</h1>
      </div>
      <div className="card">
        <div className="form-grid">
          <EntitySelect label="Company" path="/companies" value={companyId} onChange={setCompanyId} placeholder="Choose a company" />
        </div>
        <p className="muted" style={{ marginTop: '0.5rem' }}>
          Changes apply to documents created afterwards. Existing numbers are never changed. Use <code>{'{FY}'}</code> for 26-27 and <code>{'{FY4}'}</code> for 2026-27.
        </p>
      </div>
      <ErrorNotice error={series.error} />
      {series.data?.map((entry) => (
        <SeriesCard key={`${companyId}-${entry.docType}-${entry.prefix}-${entry.suffix}-${entry.digits}-${entry.nextValue}`} companyId={companyId} entry={entry} />
      ))}
      {log.data && log.data.length > 0 ? (
        <div className="card">
          <h2>Change log</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>When</th><th>Document</th><th>What</th><th>Reason</th><th>By</th></tr>
              </thead>
              <tbody>
                {log.data.map((entryLog) => (
                  <tr key={entryLog.id}>
                    <td>{formatDate(entryLog.changedAt)}</td>
                    <td>{LABELS[entryLog.docType]}</td>
                    <td>{entryLog.action === 'reset' ? `Next number ${String(entryLog.oldValues.nextValue)} → ${String(entryLog.newValues.nextValue)}` : 'Format changed'}</td>
                    <td>{entryLog.reason}</td>
                    <td>{entryLog.changedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </>
  )
}

function SeriesCard({ companyId, entry }: { companyId: string; entry: Series }) {
  const client = useQueryClient()
  const [prefix, setPrefix] = useState(entry.prefix)
  const [suffix, setSuffix] = useState(entry.suffix)
  const [digits, setDigits] = useState(String(entry.digits))
  const [restartYearly, setRestartYearly] = useState(entry.restartYearly)
  const [startValue, setStartValue] = useState(String(entry.startValue))
  const [reason, setReason] = useState('')
  const [nextNumber, setNextNumber] = useState('')
  const [resetReason, setResetReason] = useState('')
  const [notice, setNotice] = useState<string | null>(null)

  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ['numbering', companyId] })
    await client.invalidateQueries({ queryKey: ['numbering-log', companyId] })
  }

  const save = useMutation({
    mutationFn: () => api.put(`/numbering/${entry.docType}`, { companyId: Number(companyId), prefix, suffix, digits: Number(digits), restartYearly, startValue: Number(startValue), reason }),
    onSuccess: async () => { setNotice('Format saved.'); await refresh() },
  })
  const reset = useMutation({
    mutationFn: () => api.post<{ effectiveNextValue: number; skippedUsed: number; preview: string }>(`/numbering/${entry.docType}/reset`, { companyId: Number(companyId), nextNumber: Number(nextNumber), reason: resetReason }),
    onSuccess: async (result) => {
      setNotice(result.skippedUsed > 0 ? `Numbers up to ${result.effectiveNextValue - 1} are already used, so the next document will be ${result.preview}.` : `Next number set. The next document will be ${result.preview}.`)
      setNextNumber('')
      await refresh()
    },
  })

  const errors = save.error instanceof ApiError ? save.error.fieldMessages : {}
  const resetErrors = reset.error instanceof ApiError ? reset.error.fieldMessages : {}

  return (
    <section className="card" aria-label={`${LABELS[entry.docType]} numbering`}>
      <h2>
        {LABELS[entry.docType]} <span className="badge">Next: {entry.preview}</span>
      </h2>
      <Can I="update" a="Numbering">
        <div className="form-grid cols-4" style={{ marginTop: '0.75rem' }}>
          <TextField label="Prefix" value={prefix} onChange={setPrefix} error={errors.prefix} maxLength={30} />
          <TextField label="Suffix" value={suffix} onChange={setSuffix} error={errors.suffix} maxLength={30} />
          <TextField label="Digits" value={digits} onChange={setDigits} error={errors.digits} inputMode="numeric" />
          <TextField label="First number" value={startValue} onChange={setStartValue} error={errors.startValue} inputMode="numeric" />
        </div>
        <CheckField label="Restart every fiscal year (1 April)" checked={restartYearly} onChange={setRestartYearly} />
        <TextField label="Reason for change (optional)" value={reason} onChange={setReason} maxLength={500} />
        {save.error && !(save.error.message === '' ) ? <ErrorNotice error={save.error} /> : null}
        <div className="form-actions">
          <button type="button" className="btn primary" disabled={save.isPending} onClick={() => { setNotice(null); save.mutate() }}>
            Save format
          </button>
        </div>
      </Can>
      <Can I="reset" a="Numbering">
        <h3 style={{ marginTop: '1rem' }}>Set next number</h3>
        <div className="form-grid cols-3">
          <TextField label="Next number" value={nextNumber} onChange={setNextNumber} error={resetErrors.nextNumber} inputMode="numeric" />
          <TextField label="Reason" value={resetReason} onChange={setResetReason} maxLength={500} />
          <div className="field">
            <span className="label">&nbsp;</span>
            <button type="button" className="btn" disabled={reset.isPending || !nextNumber} onClick={() => { setNotice(null); reset.mutate() }}>
              Set next number
            </button>
          </div>
        </div>
        {reset.error ? <ErrorNotice error={reset.error} /> : null}
      </Can>
      {notice ? <Notice>{notice}</Notice> : null}
    </section>
  )
}
