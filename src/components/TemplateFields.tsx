// Shared form fields for creating and editing a recurring template.
// The form values are strings (form-friendly); callers convert to/from
// AddTemplatePayload.
import type { Account, ActionType, AddTemplatePayload, CashFlowTemplate } from '../types'
import { isValidAmountFor } from '../storeLogic'
import { CURRENCY } from '../config'

export interface TemplateFormValues {
  type: ActionType
  dayOfMonth: string
  amount: string
  currency: string
  accountIdFrom: string
  accountIdTo: string
  sourceLabel: string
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
  notes: t.notes,
})

export const toPayload = (
  values: TemplateFormValues,
): AddTemplatePayload => ({
  type: values.type,
  dayOfMonth: Number(values.dayOfMonth),
  amount: parseFloat(values.amount),
  currency: values.currency,
  accountIdFrom:
    values.type === 'transfer' || values.type === 'fixedDeposit'
      ? values.accountIdFrom || null
      : null,
  accountIdTo: values.accountIdTo,
  sourceLabel: values.sourceLabel.trim(),
  notes: values.notes,
})

export const hasValidAmount = (values: TemplateFormValues): boolean => {
  if (!values.amount) return false
  // A credit-card bill template carries a negative amount; everything else
  // must be positive.
  return isValidAmountFor(values.type, parseFloat(values.amount))
}

interface Props {
  values: TemplateFormValues
  onChange: (patch: Partial<TemplateFormValues>) => void
  accounts: Account[]
}

export const TemplateFields = ({ values, onChange, accounts }: Props) => {
  // Switching action type drops the account selection, which is type-specific.
  // An existing credit-card destination is kept when switching to the bill
  // type (the only valid target there), and an existing fixed-deposit
  // destination when switching to the FD type; any other retained destination is
  // cleared so a stale account can't linger as an invalid target. A no-op
  // click on the already-active type is ignored so the current selection is
  // never wiped by accident.
  const changeType = (next: ActionType) => {
    if (next === values.type) return
    const keepsTo =
      (next === 'creditBill' &&
        accounts.some(
          (a) => a.id === values.accountIdTo && a.accountType === 'credit_card',
        )) ||
      (next === 'fixedDeposit' &&
        accounts.some(
          (a) => a.id === values.accountIdTo && a.accountType === 'fixed_deposit',
        ))
    onChange(keepsTo ? { type: next } : { type: next, accountIdTo: '' })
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
            className={`segmented-btn ${values.type === 'fixedDeposit' ? 'active' : ''}`}
            onClick={() => changeType('fixedDeposit')}
          >
            Fixed deposit
          </button>
        </div>
      </div>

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

      {values.type === 'fixedDeposit' ? (
        <div className="field two-col">
          <div>
            <label htmlFor="tf-fd-from">From (bank account)</label>
            <select
              id="tf-fd-from"
              value={values.accountIdFrom}
              onChange={(e) => onChange({ accountIdFrom: e.target.value })}
            >
              <option value="">Select…</option>
              {/* FD sources are bank accounts; keep the current account as an
                  option even if it's a card so editing an imported template
                  never blanks out its value. */}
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
            <label htmlFor="tf-fd-to">Fixed deposit</label>
            <select
              id="tf-fd-to"
              value={values.accountIdTo}
              onChange={(e) => onChange({ accountIdTo: e.target.value })}
            >
              <option value="">Select…</option>
              {accounts
                .filter((a) => a.accountType === 'fixed_deposit' || a.id === values.accountIdTo)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
        </div>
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