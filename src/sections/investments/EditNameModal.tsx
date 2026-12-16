// Rename any investment. Securities, bonds, gold holdings, real-estate
// properties and foreign holdings are edited by name here (their values are
// maintained by their own record/value flows); the id, type and currency
// never change.
import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import type { StoreApi } from '../../core/useStore'
import type { Investment } from './types'

interface Props {
  store: StoreApi
  inv: Investment
  onClose: () => void
}

export const EditNameModal = ({ store, inv, onClose }: Props) => {
  const [name, setName] = useState(inv.name)
  const [error, setError] = useState<string | null>(null)

  const save = () => {
    try {
      store.renameInvestment(inv.id, name)
      store.notify('Name updated')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not rename investment.')
    }
  }

  return (
    <Modal open title={`Edit ${inv.name}`} onClose={onClose}>
      <div className="field">
        <label htmlFor="inv-name">Name *</label>
        <input
          id="inv-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <p className="muted small">
        Only the name can be edited here — the record&apos;s money is managed
        by its transactions.
      </p>

      {error && <div className="error-banner">{error}</div>}

      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          onClick={save}
          disabled={name.trim().length === 0 || name.trim() === inv.name}
        >
          Save changes
        </button>
      </div>
    </Modal>
  )
}