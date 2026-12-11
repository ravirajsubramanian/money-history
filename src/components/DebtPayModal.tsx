// Record a part or full payment against a debt. The amount is pre-filled
// with the outstanding balance, so confirming as-is clears the debt.
import { useState } from 'react'
import { Modal } from './Modal'
import { debtBalance } from '../storeLogic'
import { formatCurrency, todayISO } from '../format'
import type { Debt } from '../types'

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
      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" disabled={!canConfirm} onClick={() => onConfirm(amount, date, notes)}>
          {isFull ? 'Pay in full' : 'Pay part'}
        </button>
      </div>
    </Modal>
  )
}