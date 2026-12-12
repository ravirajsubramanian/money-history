// Edit the current value of a real-estate holding. The value never grows on
// assumptions; this is the only way it changes after creation.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { formatCurrency } from '../../../shared/format'
import type { RealEstateInvestment } from './types'

interface Props {
  investment: RealEstateInvestment
  onClose: () => void
  onConfirm: (currentValue: number) => void
}

export const RealEstateValueModal = ({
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
        Bought for{' '}
        {formatCurrency(investment.purchasePrice, investment.currency)};
        currently {formatCurrency(investment.currentValue, investment.currency)}
        . The value only changes when you edit it here.
      </p>
      <div className="field">
        <label htmlFor="re-value">Current value *</label>
        <input
          id="re-value"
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
        <button
          className="btn primary"
          onClick={save}
          disabled={!canSave}
        >
          Update value
        </button>
      </div>
    </Modal>
  )
}