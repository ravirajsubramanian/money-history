import { useState } from 'react'
import { Modal } from './Modal'
import { pendingLabel } from './labels'
import type { PendingRepeat } from '../types'

interface Props {
  repeat: PendingRepeat
  onClose: () => void
  onConfirm: (amount: number) => void
}

// Confirm a pending repeat as paid, with an optional amount adjustment that
// applies to this month only (the template is left unchanged).
export const MarkPaidModal = ({ repeat, onClose, onConfirm }: Props) => {
  const [value, setValue] = useState<string>(() => repeat.amount.toString())

  return (
    <Modal open title={`Mark as paid – ${pendingLabel(repeat, [])}`} onClose={onClose}>
      <div className="field">
        <label htmlFor="mark-paid-amount">Amount for this month</label>
        <input
          id="mark-paid-amount"
          type="number"
          min="0"
          step="0.01"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
        />
        <p className="muted small">
          Only this month&apos;s payment is affected. The template stays unchanged.
        </p>
      </div>
      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          onClick={() => {
            const amount = parseFloat(value)
            if (!(amount > 0)) return
            onConfirm(amount)
          }}
        >
          Mark as paid
        </button>
      </div>
    </Modal>
  )
}