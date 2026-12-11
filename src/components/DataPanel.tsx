// "Your data" widget: export the whole store as JSON, export cash flow as CSV,
// and import a JSON backup (with confirmation, since it replaces everything).
import { useRef, useState } from 'react'
import { Modal } from './Modal'
import { downloadCsv, downloadJson, parseStoreJson } from '../dataTransfer'
import { todayISO } from '../format'
import type { Store } from '../types'
import type { StoreApi } from '../useStore'

export const DataPanel = ({ store }: { store: StoreApi }) => {
  const fileRef = useRef<HTMLInputElement>(null)
  const [pendingImport, setPendingImport] = useState<Store | null>(null)
  const [error, setError] = useState<string | null>(null)

  const onFile = async (file: File) => {
    setError(null)
    const text = await file.text()
    const result = parseStoreJson(text)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setPendingImport(result.store)
  }

  const confirmImport = () => {
    if (!pendingImport) return
    store.importStore(pendingImport)
    setPendingImport(null)
  }

  return (
    <section className="widget">
      <div className="widget-row">
        <h2 className="widget-title">Your data</h2>
      </div>
      <p className="muted small">
        Everything is stored in this browser only. Take a backup now and then.
      </p>
      <div className="data-buttons">
        <button
          className="btn"
          onClick={() =>
            downloadJson(
              { accounts: store.accounts, actions: store.actions, templates: store.templates, investments: store.investments },
              `money-history-backup-${todayISO()}.json`,
            )
          }
        >
          Export JSON
        </button>
        <button
          className="btn"
          onClick={() =>
            downloadCsv(
              { accounts: store.accounts, actions: store.actions, templates: store.templates, investments: store.investments },
              `money-history-${todayISO()}.csv`,
            )
          }
        >
          Export CSV
        </button>
        <button className="btn" onClick={() => fileRef.current?.click()}>
          Import JSON…
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden-input"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) onFile(file)
            e.target.value = ''
          }}
        />
      </div>
      {error && <div className="error-banner">{error}</div>}

      {pendingImport && (
        <Modal
          open
          title="Replace all data?"
          onClose={() => setPendingImport(null)}
        >
          <p>
            Importing replaces everything currently in this app with{' '}
            <strong>
              {pendingImport.accounts.length} account
              {pendingImport.accounts.length === 1 ? '' : 's'}
            </strong>{' '}
            and{' '}
            <strong>
              {pendingImport.actions.length} action
              {pendingImport.actions.length === 1 ? '' : 's'}
            </strong>
            . This cannot be undone.
          </p>
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setPendingImport(null)}>
              Cancel
            </button>
            <button className="btn primary" onClick={confirmImport}>
              Replace my data
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}