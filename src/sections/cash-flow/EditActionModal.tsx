// Edit an existing recorded action (fix amount, date, accounts, source, notes).
// The action type cannot be changed here — delete and re-record for that.
import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { isValidAmountFor, knownPayees, EXTERNAL_TARGET } from './logic'
import { PayeeFields } from './PayeeFields'
import { actionLabel } from '../../shared/labels'
import type { Account } from '../accounts/types'
import type { Investment } from '../investments/types'
import type { Action, AddActionPayload } from './types'

interface Props {
  action: Action
  accounts: Account[]
  // Past actions, so the payee field can autocomplete from names already used.
  actions?: Action[]
  // Mutual-fund holdings, so an edited SIP can name its fund.
  investments?: Investment[]
  onClose: () => void
  onSave: (payload: AddActionPayload) => void
}

export const EditActionModal = ({ action, accounts, actions = [], investments = [], onClose, onSave }: Props) => {
  const [date, setDate] = useState(action.date)
  const [amount, setAmount] = useState(String(action.amount))
  const [sourceLabel, setSourceLabel] = useState(action.sourceLabel)
  const [accountIdTo, setAccountIdTo] = useState(action.accountIdTo)
  const [accountIdFrom, setAccountIdFrom] = useState(action.accountIdFrom ?? '')
  const [payee, setPayee] = useState(action.payee ?? '')
  const [investmentId, setInvestmentId] = useState(action.investmentId ?? '')
  const [notes, setNotes] = useState(action.notes)
  const [error, setError] = useState<string | null>(null)

  const isTransfer = action.type === 'transfer'
  const isCreditBill = action.type === 'creditBill'
  const isPayment = action.type === 'payment'
  const isDonation = action.type === 'donation'
  const isSip = action.type === 'sip'
  const hasExternalTarget = isPayment || isDonation || isSip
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
          isTransfer || hasExternalTarget ? accountIdFrom || null : null,
        accountIdTo: hasExternalTarget ? EXTERNAL_TARGET : accountIdTo,
        sourceLabel: sourceLabel.trim(),
        payee: isPayment || isDonation ? payee.trim() : '',
        investmentId: isSip ? investmentId || null : null,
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

      {isPayment || isDonation ? (
        <PayeeFields
          idPrefix="ea"
          accounts={accounts}
          accountIdFrom={accountIdFrom}
          payee={payee}
          suggestions={knownPayees(actions)}
          onChange={(patch) => {
            if (patch.accountIdFrom !== undefined) setAccountIdFrom(patch.accountIdFrom)
            if (patch.payee !== undefined) setPayee(patch.payee)
          }}
        />
      ) : isSip ? (
        <>
          <div className="field">
            <label htmlFor="ea-sip-from">Paid from</label>
            <select
              id="ea-sip-from"
              value={accountIdFrom}
              onChange={(e) => setAccountIdFrom(e.target.value)}
            >
              <option value="">Select…</option>
              {/* SIP sources are bank accounts; keep the current account as an
                  option even if it's not one so editing a legacy record never
                  blanks out its value. */}
              {accounts
                .filter(
                  (a) =>
                    a.accountType === 'savings' || a.id === accountIdFrom,
                )
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="ea-sip-fund">Mutual fund</label>
            <select
              id="ea-sip-fund"
              value={investmentId}
              onChange={(e) => setInvestmentId(e.target.value)}
            >
              <option value="">Select…</option>
              {investments
                .filter((inv) => inv.type === 'mutual_fund')
                .map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.name}
                  </option>
                ))}
            </select>
          </div>
        </>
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
          disabled={
            !hasAmount ||
            (isPayment || isDonation
              ? !accountIdFrom || !payee.trim()
              : isSip
                ? !accountIdFrom || !investmentId
                : !accountIdTo)
          }
        >
          Save changes
        </button>
      </div>
    </Modal>
  )
}