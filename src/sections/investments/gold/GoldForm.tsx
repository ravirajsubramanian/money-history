// Add a physical-gold holding. Items (coins / jewellery) are added one at a
// time on the holding card; each is valued at its weight × the current rate
// for its karat.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import type { StoreApi } from '../../../core/useStore'
import { CURRENCY } from '../../../config'

interface Props {
  store: StoreApi
}

export const GoldForm = ({ store }: Props) => {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const openAdd = () => {
    setName('')
    setError(null)
    setOpen(true)
  }

  const canSave = name.trim().length > 0

  const save = () => {
    try {
      store.addGold({ name: name.trim(), currency: CURRENCY })
      setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create gold holding.')
    }
  }

  return (
    <>
      <button className="btn" onClick={openAdd}>
        + Add Gold
      </button>
      <Modal
        open={open}
        title="Add Investment – Gold"
        onClose={() => setOpen(false)}
      >
        <div className="field">
          <label htmlFor="gold-name">Name *</label>
          <input
            id="gold-name"
            value={name}
            aria-required="true"
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Family Gold"
          />
        </div>
        <p className="muted small">
          Items of coins and jewellery are added to this holding one at a
          time. Each is valued at its weight in grams times the current rate
          for its karat.
        </p>

        {error && <div className="error-banner">{error}</div>}

        <div className="modal-actions">
          <button className="btn ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={!canSave}>
            Add gold
          </button>
        </div>
      </Modal>
    </>
  )
}