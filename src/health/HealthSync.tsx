import { useState } from 'react'
import { healthNativeAvailable, readNativeHealth } from './nativeHealth'
import type { HealthExportResult } from './parseHealthExport'
import './health.css'

export function HealthSync({ onImport }: { onImport: (result: HealthExportResult) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!healthNativeAvailable()) return null

  return (
    <div className="health-sync">
      <button
        type="button"
        className="btn ghost"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          setError(null)
          void readNativeHealth()
            .then(onImport)
            .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Apple Health could not be read.'))
            .finally(() => setBusy(false))
        }}
      >
        {busy ? 'Reading Apple Health…' : 'Import from Apple Health'}
      </button>
      {error && <p className="form-msg error" role="alert">{error}</p>}
    </div>
  )
}
