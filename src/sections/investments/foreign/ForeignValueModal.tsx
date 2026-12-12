// Edit the value of an RSU or foreign-investment holding. The value is
// entered by the user in the holding's own currency and never changes on its
// own; this is the only way it moves after creation.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { formatCurrency } from '../../../shared/format'
import type { ForeignHoldingInvestment } from './types'

interface Props {
  investment: ForeignHoldingInvestment
  onClose: () => void
  onConfirm: (currentValue: number) => void
}

export const ForeignValueModal = ({
  investment,
  onClose,
  onConfirm,
}: Props) => {
  const [value, setValue] = useState(String(investment.currentValue))
  const [error, setError] = useState<string | null>(null)

  const amount = parseFloat(value)
  const canSave = Number.isFinite(amount) && amount >= 0

  const save = () => {
    if (!Number.isFinite(amount) || amount < 0) {
      setError('Current value must be zero or greater.')
      return
    }
    onConfirm(amount)
  }

  return (
    <Modal
      open
      title={`Update value – ${investment.name}`}
      onClose={onClose}
    >
      <p className="muted small">
        Currently{' '}
        {formatCurrency(investment.currentValue, investment.currency)}. The
        value is stored in {investment.currency} as entered — amounts are not
        converted to INR — and only changes when you edit it here.
      </p>
      <div className="field">
        <label htmlFor="foreign-value">Current value *</label>
        <input
          id="foreign-value"
          type="number"
          min="0"
          step="0.01"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" onClick={save} disabled={!canSave}>
          Update value
        </button>
      </div>
    </Modal>
  )
}