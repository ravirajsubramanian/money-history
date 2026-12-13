import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { pendingLabel } from '../../shared/labels'
import { isValidAmountFor } from '../cash-flow/logic'
import type { PendingRepeat } from './types'

interface Props {
  repeat: PendingRepeat
  // A validation error from a failed confirm attempt (set by the store),
  // shown inside the modal so the user learns why nothing happened.
  error?: string | null
  onClose: () => void
  onConfirm: (amount: number) => void
}

// Confirm a pending repeat as paid, with an optional amount adjustment that
// applies to this month only (the template is left unchanged).
export const MarkPaidModal = ({ repeat, error, onClose, onConfirm }: Props) => {
  const [value, setValue] = useState<string>(() => repeat.amount.toString())
  // A credit-card bill repeat is paid as a negative amount; others positive.
  const isCreditBill = repeat.type === 'creditBill'
  const amount = parseFloat(value)
  // Disable the confirm button until the amount is valid for this repeat's
  // type, instead of silently doing nothing on click.
  const canConfirm = isValidAmountFor(repeat.type, amount)

  return (
    <Modal open title={`Mark as paid – ${pendingLabel(repeat, [])}`} onClose={onClose}>
      <div className="field">
        <label htmlFor="mark-paid-amount">Amount for this month</label>
        <input
          id="mark-paid-amount"
          type="number"
          min={isCreditBill ? undefined : 0}
          step="0.01"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
        />
        <p className="muted small">
          {isCreditBill
            ? 'Keep the bill as a negative amount. '
            : ''}
          Only this month&apos;s payment is affected. The template stays unchanged.
        </p>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          disabled={!canConfirm}
          onClick={() => {
            onConfirm(amount)
          }}
        >
          Mark as paid
        </button>
      </div>
    </Modal>
  )
}