// Edit an existing recorded action (fix amount, date, accounts, source, notes).
// The action type cannot be changed here — delete and re-record for that.
import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { FormIncomplete } from '../../ui/FormIncomplete'
import { isValidAmountFor, knownPayees, EXTERNAL_TARGET } from './logic'
import { PayeeFields } from './PayeeFields'
import { actionLabel } from '../../shared/labels'
import type { Account } from '../accounts/types'
import type { Investment } from '../investments/types'
import type { Debt } from '../debts/types'
import type { Action, AddActionPayload } from './types'

interface Props {
  action: Action
  accounts: Account[]
  // Past actions, so the payee field can autocomplete from names already used.
  actions?: Action[]
  // Mutual-fund holdings, so an edited SIP can name its fund.
  investments?: Investment[]
  // Tracked debts, so an edited loan repayment can name its debt.
  debts?: Debt[]
  // True when a loan repayment's debt payment is already recorded: its debt
  // is then locked (delete and re-record to change it).
  loanDebtLocked?: boolean
  onClose: () => void
  onSave: (payload: AddActionPayload) => void
}

export const EditActionModal = ({ action, accounts, actions = [], investments = [], debts = [], loanDebtLocked = false, onClose, onSave }: Props) => {
  const [date, setDate] = useState(action.date)
  const [amount, setAmount] = useState(String(action.amount))
  const [sourceLabel, setSourceLabel] = useState(action.sourceLabel)
  const [accountIdTo, setAccountIdTo] = useState(action.accountIdTo)
  const [accountIdFrom, setAccountIdFrom] = useState(action.accountIdFrom ?? '')
  const [payee, setPayee] = useState(action.payee ?? '')
  const [investmentId, setInvestmentId] = useState(action.investmentId ?? '')
  const [debtId, setDebtId] = useState(action.debtId ?? '')
  const [notes, setNotes] = useState(action.notes)
  const [error, setError] = useState<string | null>(null)

  const isTransfer = action.type === 'transfer'
  const isCreditBill = action.type === 'creditBill'
  const isPayment = action.type === 'payment'
  const isDonation = action.type === 'donation'
  const isSip = action.type === 'sip'
  const isLoanRepayment = action.type === 'loanRepayment'
  const hasExternalTarget =
    isPayment || isDonation || isSip || isLoanRepayment
  const isSalary =
    !isTransfer &&
    !isCreditBill &&
    !isPayment &&
    !isDonation &&
    !isSip &&
    !isLoanRepayment

  const amt = parseFloat(amount)
  // The single source of truth for the Save gate and the "Still needed"
  // hint. Mirrors the store-side rules in validateAddAction that actually
  // block saving this action (credit-card bills are negative amounts; every
  // other action must be positive).
  const editMissing: string[] = []
  if (!Number.isFinite(amt)) {
    editMissing.push('Amount must be a number.')
  } else if (!isValidAmountFor(action.type, amt)) {
    editMissing.push(
      action.type === 'creditBill'
        ? 'A credit card bill must be entered as a negative amount, e.g. -2500.'
        : 'Amount must be greater than zero.',
    )
  }
  if ((isPayment || isDonation) && !accountIdFrom) {
    editMissing.push('Choose the account to pay from.')
  }
  if (isPayment && !payee.trim()) {
    editMissing.push('Enter the payee name.')
  }
  if (isDonation && !payee.trim()) {
    editMissing.push('Name the cause of the donation.')
  }
  if (isCreditBill && !accountIdTo) {
    editMissing.push('Choose the credit card the bill belongs to.')
  }
  if (isSip && !accountIdFrom) {
    editMissing.push('Choose the bank account the SIP is paid from.')
  }
  if (isSip && !investmentId) {
    editMissing.push('Choose the mutual fund the SIP invests in.')
  }
  if (isLoanRepayment && !accountIdFrom) {
    editMissing.push('Choose the bank account the repayment is paid from.')
  }
  if (isLoanRepayment && !debtId) {
    editMissing.push('Choose the debt being repaid.')
  }
  if (isSalary && !accountIdTo) {
    editMissing.push('Choose the bank account to deposit the salary into.')
  }
  if (isTransfer && !accountIdFrom) {
    editMissing.push('Choose the account to transfer from.')
  }
  if (isTransfer && !accountIdTo) {
    editMissing.push('Choose the account to transfer to.')
  }
  if (
    isTransfer &&
    accountIdFrom &&
    accountIdTo &&
    accountIdFrom === accountIdTo
  ) {
    editMissing.push('A transfer needs two different accounts.')
  }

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
        debtId: isLoanRepayment ? debtId || null : null,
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
      ) : isLoanRepayment ? (
        <>
          <div className="field">
            <label htmlFor="ea-loan-debt">Debt</label>
            <select
              id="ea-loan-debt"
              value={debtId}
              disabled={loanDebtLocked}
              onChange={(e) => setDebtId(e.target.value)}
            >
              <option value="">Select…</option>
              {debts
                .filter((d) => d.id === debtId || !loanDebtLocked)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
            </select>
            {loanDebtLocked && (
              <p className="muted small">
                The repayment is already recorded against this debt — delete
                the action and re-record it to change the debt.
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="ea-loan-from">Paid from</label>
            <select
              id="ea-loan-from"
              value={accountIdFrom}
              onChange={(e) => setAccountIdFrom(e.target.value)}
            >
              <option value="">Select…</option>
              {/* Loan repayments are funded from bank accounts; keep the
                  current account as an option even if it's not one so
                  editing a legacy record never blanks out its value. */}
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
        </>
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

      <FormIncomplete reasons={editMissing} />

      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          onClick={save}
          disabled={editMissing.length > 0}
        >
          Save changes
        </button>
      </div>
    </Modal>
  )
}