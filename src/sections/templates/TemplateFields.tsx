// Shared form fields for creating and editing a recurring template.
// The form values are strings (form-friendly); callers convert to/from
// AddTemplatePayload.
import type { Account } from '../accounts/types'
import type { Action, ActionType } from '../cash-flow/types'
import type { Investment } from '../investments/types'
import type { Debt } from '../debts/types'
import type { AddTemplatePayload, CashFlowTemplate } from './types'
import { isValidAmountFor, knownPayees, isAutomaticType, EXTERNAL_TARGET } from '../cash-flow/logic'
import { PayeeFields } from '../cash-flow/PayeeFields'
import { CURRENCY } from '../../config'

export interface TemplateFormValues {
  type: ActionType
  dayOfMonth: string
  amount: string
  currency: string
  accountIdFrom: string
  accountIdTo: string
  sourceLabel: string
  payee: string
  investmentId: string
  debtId: string
  notes: string
}

export const emptyTemplateValues: TemplateFormValues = {
  type: 'salary',
  dayOfMonth: '1',
  amount: '',
  currency: CURRENCY,
  accountIdFrom: '',
  accountIdTo: '',
  sourceLabel: '',
  payee: '',
  investmentId: '',
  debtId: '',
  notes: '',
}

export const valuesFromTemplate = (t: CashFlowTemplate): TemplateFormValues => ({
  type: t.type,
  dayOfMonth: String(t.dayOfMonth),
  amount: String(t.amount),
  currency: t.currency,
  accountIdFrom: t.accountIdFrom ?? '',
  accountIdTo: t.accountIdTo,
  sourceLabel: t.sourceLabel,
  payee: t.payee ?? '',
  investmentId: t.investmentId ?? '',
  debtId: t.debtId ?? '',
  notes: t.notes,
})

export const toPayload = (
  values: TemplateFormValues,
): AddTemplatePayload => {
  const hasFrom =
    values.type === 'transfer' ||
    values.type === 'payment' ||
    values.type === 'donation' ||
    values.type === 'sip' ||
    values.type === 'loanRepayment'
  const externalTarget =
    values.type === 'payment' ||
    values.type === 'donation' ||
    values.type === 'sip' ||
    values.type === 'loanRepayment'
  return {
    type: values.type,
    dayOfMonth: Number(values.dayOfMonth),
    amount: parseFloat(values.amount),
    currency: values.currency,
    accountIdFrom: hasFrom ? values.accountIdFrom || null : null,
    accountIdTo: externalTarget ? EXTERNAL_TARGET : values.accountIdTo,
    sourceLabel: values.sourceLabel.trim(),
    payee:
      values.type === 'payment' || values.type === 'donation'
        ? values.payee.trim()
        : '',
    investmentId: values.type === 'sip' ? values.investmentId || null : null,
    debtId:
      values.type === 'loanRepayment' ? values.debtId || null : null,
    notes: values.notes,
  }
}

export const hasValidAmount = (values: TemplateFormValues): boolean => {
  if (!values.amount) return false
  // A credit-card bill template carries a negative amount; everything else
  // must be positive.
  return isValidAmountFor(values.type, parseFloat(values.amount))
}

// The user-facing reasons the create/edit template buttons are gated off —
// one short sentence per missing or wrong field, mirroring the validation
// rules in cash-flow/logic.ts (isValidAmountFor / validateAddAction). This
// is the single source of truth: the buttons gate on its length, and
// FormIncomplete renders it as the "Still needed" checklist.
export const missingReasonsForTemplate = (
  values: TemplateFormValues,
): string[] => {
  const reasons: string[] = []
  const day = Number(values.dayOfMonth)
  if (
    values.dayOfMonth.trim() === '' ||
    !Number.isInteger(day) ||
    day < 1 ||
    day > 31
  ) {
    reasons.push('Enter the recurring day of month as a whole number from 1 to 31.')
  }
  if (!values.amount) {
    reasons.push('Enter an amount.')
  } else if (!hasValidAmount(values)) {
    reasons.push(
      values.type === 'creditBill'
        ? 'Enter the bill as a negative amount (e.g. -2500).'
        : 'The amount must be greater than zero.',
    )
  }
  if (values.type === 'creditBill' && !values.accountIdTo) {
    reasons.push('Choose the credit card the bill is for.')
  }
  if (values.type === 'payment' || values.type === 'donation') {
    if (!values.accountIdFrom) {
      reasons.push('Choose the account to pay from.')
    }
    if (!values.payee.trim()) {
      reasons.push(
        values.type === 'donation'
          ? 'Enter the cause the donation pays.'
          : 'Enter the payee name.',
      )
    }
  }
  if (values.type === 'sip') {
    if (!values.accountIdFrom) {
      reasons.push('Choose the bank account the SIP is paid from.')
    }
    if (!values.investmentId) {
      reasons.push('Choose the mutual fund the SIP invests in.')
    }
  }
  if (values.type === 'loanRepayment') {
    if (!values.debtId) {
      reasons.push('Choose the debt being repaid.')
    }
    if (!values.accountIdFrom) {
      reasons.push('Choose the bank account the repayment is paid from.')
    }
  }
  return reasons
}

// Whether a template can be saved — derived from the reasons list so the
// gate and the "Still needed" checklist can never drift apart.
export const canSaveTemplate = (values: TemplateFormValues): boolean =>
  missingReasonsForTemplate(values).length === 0

interface Props {
  values: TemplateFormValues
  onChange: (patch: Partial<TemplateFormValues>) => void
  accounts: Account[]
  // Past actions, so the payee field can autocomplete from names used before.
  actions?: Action[]
  // Mutual-fund holdings a SIP template can invest in.
  investments?: Investment[]
  // Tracked debts a loan-repayment template can repay.
  debts?: Debt[]
}

export const TemplateFields = ({ values, onChange, accounts, actions = [], investments = [], debts = [] }: Props) => {
  // Switching action type drops the account selection, which is type-specific.
  // An existing credit-card destination is kept when switching to the bill
  // type (the only valid target there); any other retained destination is
  // cleared so a stale account can't linger as an invalid target. A no-op
  // click on the already-active type is ignored so the current selection is
  // never wiped by accident.
  const changeType = (next: ActionType) => {
    if (next === values.type) return
    const keepsCard =
      next === 'creditBill' &&
      accounts.some(
        (a) => a.id === values.accountIdTo && a.accountType === 'credit_card',
      )
    onChange(
      keepsCard
        ? { type: next }
        : { type: next, accountIdTo: '', investmentId: '', debtId: '' },
    )
  }

  return (
    <>
      <div className="field">
        <label>Action type</label>
        <div className="segmented">
          <button
            type="button"
            className={`segmented-btn ${values.type === 'salary' ? 'active' : ''}`}
            onClick={() => changeType('salary')}
          >
            Income (salary)
          </button>
          <button
            type="button"
            className={`segmented-btn ${values.type === 'transfer' ? 'active' : ''}`}
            onClick={() => changeType('transfer')}
          >
            Transfer
          </button>
          <button
            type="button"
            className={`segmented-btn ${values.type === 'creditBill' ? 'active' : ''}`}
            onClick={() => changeType('creditBill')}
          >
            Credit card bill
          </button>
          <button
            type="button"
            className={`segmented-btn ${values.type === 'payment' ? 'active' : ''}`}
            onClick={() => changeType('payment')}
          >
            Pay external payee
          </button>
          <button
            type="button"
            className={`segmented-btn ${values.type === 'sip' ? 'active' : ''}`}
            onClick={() => changeType('sip')}
          >
            SIP
          </button>
          <button
            type="button"
            className={`segmented-btn ${values.type === 'donation' ? 'active' : ''}`}
            onClick={() => changeType('donation')}
          >
            Donation
          </button>
          <button
            type="button"
            className={`segmented-btn ${values.type === 'loanRepayment' ? 'active' : ''}`}
            onClick={() => changeType('loanRepayment')}
          >
            Loan repayment
          </button>
        </div>
      </div>

      {isAutomaticType(values.type) && (
        <p className="muted small">
          This type is automated: the deduction records itself on the
          recurring day — no “mark as paid” needed.
        </p>
      )}

      <div className="field">
        <label htmlFor="tf-day">Recurring day of month *</label>
        <input
          id="tf-day"
          type="number"
          min="1"
          max="31"
          value={values.dayOfMonth}
          onChange={(e) => onChange({ dayOfMonth: e.target.value })}
        />
      </div>

      <div className="field">
        <label htmlFor="tf-amount">Amount *</label>
        <input
          id="tf-amount"
          type="number"
          min={values.type === 'creditBill' ? undefined : 0}
          step="0.01"
          value={values.amount}
          onChange={(e) => onChange({ amount: e.target.value })}
        />
        {values.type === 'creditBill' && (
          <p className="muted small">
            Enter the bill as a negative amount, e.g. -2500.
          </p>
        )}
      </div>

      {values.type === 'payment' || values.type === 'donation' ? (
        <PayeeFields
          idPrefix="tf"
          accounts={accounts}
          accountIdFrom={values.accountIdFrom}
          payee={values.payee}
          suggestions={knownPayees(actions)}
          showCardHint
          onChange={(patch) => onChange(patch)}
        />
      ) : values.type === 'loanRepayment' ? (
        <>
          <div className="field">
            <label htmlFor="tf-loan-debt">Debt *</label>
            <select
              id="tf-loan-debt"
              value={values.debtId}
              onChange={(e) => onChange({ debtId: e.target.value })}
            >
              <option value="">Select…</option>
              {debts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            {debts.length === 0 && (
              <p className="muted small">
                No debts tracked yet — add one from the Investments &amp;
                Debts page first.
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="tf-loan-from">Paid from</label>
            <select
              id="tf-loan-from"
              value={values.accountIdFrom}
              onChange={(e) => onChange({ accountIdFrom: e.target.value })}
            >
              <option value="">Select…</option>
              {/* Loan repayments are funded from bank accounts only. */}
              {accounts
                .filter(
                  (a) =>
                    a.accountType === 'savings' ||
                    a.id === values.accountIdFrom,
                )
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
          <p className="muted small">
            Marking the repeat as paid records the repayment against the debt
            and the funding transfer together.
          </p>
        </>
      ) : values.type === 'sip' ? (
        <>
          <div className="field">
            <label htmlFor="tf-sip-from">Paid from</label>
            <select
              id="tf-sip-from"
              value={values.accountIdFrom}
              onChange={(e) => onChange({ accountIdFrom: e.target.value })}
            >
              <option value="">Select…</option>
              {/* SIPs are funded from bank accounts only. */}
              {accounts
                .filter(
                  (a) =>
                    a.accountType === 'savings' ||
                    a.id === values.accountIdFrom,
                )
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="tf-sip-fund">Mutual fund *</label>
            <select
              id="tf-sip-fund"
              value={values.investmentId}
              onChange={(e) => onChange({ investmentId: e.target.value })}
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
            <p className="muted small">
              The units bought each month are unknown until the NAV is
              entered; each SIP then shows as a to-do to complete it.
            </p>
          </div>
        </>
      ) : values.type === 'creditBill' ? (
        <div className="field">
          <label htmlFor="tf-card">Credit card</label>
          <select
            id="tf-card"
            value={values.accountIdTo}
            onChange={(e) => onChange({ accountIdTo: e.target.value })}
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
      ) : values.type === 'salary' ? (
        <>
          <div className="field">
            <label htmlFor="tf-source">From (external source)</label>
            <input
              id="tf-source"
              value={values.sourceLabel}
              onChange={(e) => onChange({ sourceLabel: e.target.value })}
              placeholder="e.g. Acme Corp"
            />
          </div>
          <div className="field">
            <label htmlFor="tf-deposit">Deposit into</label>
            <select
              id="tf-deposit"
              value={values.accountIdTo}
              onChange={(e) => onChange({ accountIdTo: e.target.value })}
            >
              <option value="">Select…</option>
              {/* Salary deposits go to bank accounts; keep the current account
                  as an option even if it's a card so editing an imported
                  template never blanks out its value. */}
              {accounts
                .filter((a) => a.accountType === 'savings' || a.id === values.accountIdTo)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
        </>
      ) : (
        <div className="field two-col">
          <div>
            <label htmlFor="tf-from">From</label>
            <select
              id="tf-from"
              value={values.accountIdFrom}
              onChange={(e) => onChange({ accountIdFrom: e.target.value })}
            >
              <option value="">Select…</option>
              {/* Transfer sources are bank accounts; keep the current account
                  as an option even if it's a card so editing an imported
                  template never blanks out its value. */}
              {accounts
                .filter((a) => a.accountType === 'savings' || a.id === values.accountIdFrom)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="tf-to">To</label>
            <select
              id="tf-to"
              value={values.accountIdTo}
              onChange={(e) => onChange({ accountIdTo: e.target.value })}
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
      )}

      <div className="field">
        <label htmlFor="tf-notes">Notes</label>
        <input
          id="tf-notes"
          value={values.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          placeholder="optional"
        />
      </div>
    </>
  )
}