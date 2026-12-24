import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { FormIncomplete } from '../../ui/FormIncomplete'
import { pendingLabel } from '../../shared/labels'
import { isValidAmountFor } from '../cash-flow/logic'
import type { PendingRepeat } from './types'

interface Props {
  repeat: PendingRepeat
  // A refusal from the failed confirm attempt (store.error), shown inside
  // the dialog so the user can see why the payment was not recorded and
  // fix the amount without closing. The app-level banner in Layout also
  // covers operations with no open dialog.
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
  // Gate the confirm button on a user-facing reasons list instead of a bare
  // boolean: while the amount is wrong for this repeat's type, the reason
  // says which sign is missing (the rule lives in isValidAmountFor).
  const missing = isValidAmountFor(repeat.type, amount)
    ? []
    : [
        repeat.type === 'creditBill'
          ? 'Enter the bill as a negative amount (e.g. -2500).'
          : 'The amount must be greater than zero.',
      ]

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

      <FormIncomplete reasons={missing} />

      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          disabled={missing.length > 0}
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