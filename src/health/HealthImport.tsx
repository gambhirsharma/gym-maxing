import { useId, useState } from 'react'
import { parseHealthExport, type HealthExportResult } from './parseHealthExport'
import { xmlFromHealthFile } from './unzipExport'
import './health.css'

export type { HealthExportResult }

export type HealthImportProps = {
  /** Called with the parsed export after the user confirms the preview. */
  onImport: (result: HealthExportResult) => void
  /** Optional back/cancel control. */
  onCancel?: () => void
}

const PREVIEW = 8

function hasRows(result: HealthExportResult) {
  return result.weights.length + result.restingHr.length + result.steps.length + result.sleepHours.length > 0
}

function recent<T>(rows: T[]) {
  return rows.slice(-PREVIEW).reverse()
}

export function HealthImport({ onImport, onCancel }: HealthImportProps) {
  const inputId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [result, setResult] = useState<HealthExportResult | null>(null)

  const pick = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setResult(null)
    setFileName(file.name)

    setBusy(true)
    try {
      const text = await xmlFromHealthFile(file)
      setResult(parseHealthExport(text))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="health-import" aria-labelledby={`${inputId}-title`}>
      <header className="health-import-head">
        <h2 id={`${inputId}-title`}>Import Apple Health</h2>
        <p className="muted">
          Upload the Apple Health zip or <code>export.xml</code>. The file stays on this device and is never uploaded.
        </p>
      </header>

      <label className="health-pick" htmlFor={inputId}>
        <span>{fileName ? 'Choose another file' : 'Choose zip or export.xml'}</span>
        <input
          id={inputId}
          type="file"
          accept=".xml,.zip,application/xml,text/xml,application/zip"
          disabled={busy}
          onChange={(e) => {
            void pick(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>

      {fileName && <p className="health-file muted">{fileName}</p>}
      {busy && <p className="muted" role="status">Reading the export…</p>}
      {error && <p className="health-msg error" role="alert">{error}</p>}

      {result && (
        <div className="health-preview">
          <div className="health-stats">
            <div><b>{result.weights.length}</b><span>Weights</span></div>
            <div><b>{result.restingHr.length}</b><span>Resting HR</span></div>
            <div><b>{result.sleepHours.length}</b><span>Sleep nights</span></div>
            <div><b>{result.steps.length}</b><span>Step days</span></div>
          </div>

          {result.warnings.length > 0 && (
            <ul className="health-warnings">
              {result.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}

          <PreviewList
            title="Weight"
            empty="No weight readings in the last 90 days."
            rows={recent(result.weights).map((r) => ({ date: r.date, value: `${r.kg} kg` }))}
          />
          <PreviewList
            title="Resting heart rate"
            empty="No resting heart rate readings in the last 90 days."
            rows={recent(result.restingHr).map((r) => ({ date: r.date, value: `${r.bpm} bpm` }))}
          />
          <PreviewList
            title="Sleep"
            empty="No sleep records in the last 90 days."
            rows={recent(result.sleepHours).map((r) => ({ date: r.date, value: `${r.hours} h` }))}
          />
          <PreviewList
            title="Steps"
            empty="No step counts in the last 90 days."
            rows={recent(result.steps).map((r) => ({ date: r.date, value: r.count.toLocaleString() }))}
          />

          <div className="health-actions">
            {onCancel && (
              <button type="button" className="health-btn ghost" onClick={onCancel}>Cancel</button>
            )}
            <button
              type="button"
              className="health-btn primary"
              disabled={!hasRows(result)}
              onClick={() => onImport(result)}
            >
              Import
            </button>
          </div>
        </div>
      )}

      {!result && onCancel && (
        <button type="button" className="health-btn ghost" onClick={onCancel}>Cancel</button>
      )}
    </section>
  )
}

function PreviewList({ title, empty, rows }: { title: string; empty: string; rows: { date: string; value: string }[] }) {
  return (
    <div className="health-block">
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <ul>
          {rows.map((row) => (
            <li key={row.date}>
              <span>{row.date}</span>
              <b>{row.value}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
