// Record a part or full payment against a debt. The amount is pre-filled
// with the outstanding balance, so confirming as-is clears the debt.
import { useState } from 'react'
import { Modal } from '../../ui/Modal'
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
  const canConfirm =
    Number.isFinite(amount) && amount > 0 && amount <= balance && date !== ''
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
      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          disabled={!canConfirm}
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
