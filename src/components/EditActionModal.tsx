// Edit an existing recorded action (fix amount, date, accounts, source, notes).
// The action type cannot be changed here — delete and re-record for that.
import { useState } from 'react'
import { Modal } from './Modal'
import { actionLabel } from './labels'
import { isValidAmountFor } from '../storeLogic'
import type { Account, Action, AddActionPayload } from '../types'

interface Props {
  action: Action
  accounts: Account[]
  onClose: () => void
  onSave: (payload: AddActionPayload) => void
}

export const EditActionModal = ({ action, accounts, onClose, onSave }: Props) => {
  const [date, setDate] = useState(action.date)
  const [amount, setAmount] = useState(String(action.amount))
  const [sourceLabel, setSourceLabel] = useState(action.sourceLabel)
  const [accountIdTo, setAccountIdTo] = useState(action.accountIdTo)
  const [accountIdFrom, setAccountIdFrom] = useState(action.accountIdFrom ?? '')
  const [notes, setNotes] = useState(action.notes)
  const [error, setError] = useState<string | null>(null)

  const isTransfer = action.type === 'transfer'
  const isCreditBill = action.type === 'creditBill'
  const isFixedDeposit = action.type === 'fixedDeposit'
  // Credit-card bills are negative amounts; other actions must be positive.
  const hasAmount = isValidAmountFor(action.type, parseFloat(amount))

  const save = () => {
    if (!date) {
      setError('Please choose a date before saving.')
      return
    }
    try {
      onSave({
        type: action.type,
        date,
        amount: parseFloat(amount),
        currency: action.currency,
        accountIdFrom:
          isTransfer || isFixedDeposit ? accountIdFrom || null : null,
        accountIdTo,
        sourceLabel: sourceLabel.trim(),
        notes,
        status: action.status,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update action.')
    }
  }

  return (
    <Modal
      open
      title={`Edit action – ${actionLabel(action, accounts)}`}
      onClose={onClose}
    >
      <div className="field">
        <label htmlFor="ea-date">Date</label>
        <input
          id="ea-date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="ea-amount">Amount *</label>
        <input
          id="ea-amount"
          type="number"
          min={isCreditBill ? undefined : 0}
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        {isCreditBill && (
          <p className="muted small">
            Keep the bill as a negative amount, e.g. -2500.
          </p>
        )}
      </div>

      {isFixedDeposit ? (
        <div className="field two-col">
          <div>
            <label htmlFor="ea-fd-from">From (bank account)</label>
            <select
              id="ea-fd-from"
              value={accountIdFrom}
              onChange={(e) => setAccountIdFrom(e.target.value)}
            >
              <option value="">Select…</option>
              {/* FD sources are bank accounts; keep the current account as an
                  option even if it's a card so editing an imported record
                  never blanks out its value. */}
              {accounts
                .filter((a) => a.accountType === 'savings' || a.id === accountIdFrom)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="ea-fd-to">Fixed deposit</label>
            <select
              id="ea-fd-to"
              value={accountIdTo}
              onChange={(e) => setAccountIdTo(e.target.value)}
            >
              <option value="">Select…</option>
              {accounts
                .filter((a) => a.accountType === 'fixed_deposit' || a.id === accountIdTo)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
        </div>
      ) : isCreditBill ? (
        <div className="field">
          <label htmlFor="ea-card">Credit card</label>
          <select
            id="ea-card"
            value={accountIdTo}
            onChange={(e) => setAccountIdTo(e.target.value)}
          >
            <option value="">Select…</option>
            {accounts
              .filter((a) => a.accountType === 'credit_card')
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        </div>
      ) : isTransfer ? (
        <div className="field two-col">
          <div>
            <label htmlFor="ea-from">From</label>
            <select
              id="ea-from"
              value={accountIdFrom}
              onChange={(e) => setAccountIdFrom(e.target.value)}
            >
              <option value="">Select…</option>
              {/* Transfer sources are bank accounts; keep the current account
                  as an option even if it's a card so editing an imported
                  record never blanks out its value. */}
              {accounts
                .filter((a) => a.accountType === 'savings' || a.id === accountIdFrom)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="ea-to">To</label>
            <select
              id="ea-to"
              value={accountIdTo}
              onChange={(e) => setAccountIdTo(e.target.value)}
            >
              <option value="">Select…</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : (
        <>
          <div className="field">
            <label htmlFor="ea-source">From (external source)</label>
            <input
              id="ea-source"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              placeholder="e.g. Acme Corp"
            />
          </div>
          <div className="field">
            <label htmlFor="ea-to-income">Deposit into</label>
            <select
              id="ea-to-income"
              value={accountIdTo}
              onChange={(e) => setAccountIdTo(e.target.value)}
            >
              <option value="">Select…</option>
              {/* Salary deposits go to bank accounts; keep the current account
                  as an option even if it's a card so editing an imported
                  record never blanks out its value. */}
              {accounts
                .filter((a) => a.accountType === 'savings' || a.id === accountIdTo)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
        </>
      )}

      <div className="field">
        <label htmlFor="ea-notes">Notes</label>
        <input
          id="ea-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="optional"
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
          disabled={!hasAmount || !accountIdTo}
        >
          Save changes
        </button>
      </div>
    </Modal>
  )
}