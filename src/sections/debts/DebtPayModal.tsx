// Record a part or full payment against a debt. The amount is pre-filled
// with the outstanding balance, so confirming as-is clears the debt.
import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { FormIncomplete } from '../../ui/FormIncomplete'
import { debtBalance } from './logic'
import { formatCurrency, todayISO } from '../../shared/format'
import type { Debt } from './types'

interface Props {
  debt: Debt
  onClose: () => void
  onConfirm: (amount: number, date: string, notes: string) => void
}

export const DebtPayModal = ({ debt, onClose, onConfirm }: Props) => {
  const balance = debtBalance(debt)
  const [value, setValue] = useState(() => balance.toString())
  const [date, setDate] = useState(todayISO())
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const amount = parseFloat(value)
  // The single source of truth for the confirm gate; canConfirm keeps the
  // exact same conditions it always had.
  const missing: string[] = []
  if (!Number.isFinite(amount)) {
    missing.push('Enter the payment amount as a number.')
  } else if (amount <= 0) {
    missing.push('The payment amount must be greater than zero.')
  } else if (amount > balance) {
    missing.push(
      'The payment amount cannot be more than the outstanding balance.',
    )
  }
  if (date === '') {
    missing.push('The payment date is required.')
  }
  const canConfirm = missing.length === 0
  const isFull = canConfirm && amount >= balance

  return (
    <Modal open title={`Pay – ${debt.name}`} onClose={onClose}>
      <div className="field">
        <label htmlFor="debt-pay-amount">
          Payment amount (outstanding {formatCurrency(balance, debt.currency)})
        </label>
        <input
          id="debt-pay-amount"
          type="number"
          min="0"
          step="0.01"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
        />
        <p className="muted small">
          {isFull
            ? 'This clears the debt in full.'
            : 'Enter a smaller amount to make a part payment.'}
        </p>
        <p className="muted small">
          Reminder: the bank transfer that funds this payment is recorded
          separately, under Cash Flow.
        </p>
      </div>
      <div className="field">
        <label htmlFor="debt-pay-date">Payment date</label>
        <input
          id="debt-pay-date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="debt-pay-notes">Notes (optional)</label>
        <textarea
          id="debt-pay-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. paid via net banking"
        />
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
            // Validation failures (e.g. an overpayment recorded against a
            // backdated balance) surface in the modal instead of throwing.
            try {
              onConfirm(amount, date, notes)
            } catch (e) {
              setError(
                e instanceof Error ? e.message : 'Could not record payment.',
              )
            }
          }}
        >
          {isFull ? 'Pay in full' : 'Pay part'}
        </button>
      </div>
    </Modal>
  )
}
