// Shared form fields for creating and editing a recurring template.
// The form values are strings (form-friendly); callers convert to/from
// AddTemplatePayload.
import type { Account, ActionType, AddTemplatePayload, CashFlowTemplate } from '../types'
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
  accountIdFrom: values.type === 'transfer' ? values.accountIdFrom || null : null,
  accountIdTo: values.accountIdTo,
  sourceLabel: values.sourceLabel.trim(),
  notes: values.notes,
})

export const hasValidAmount = (values: TemplateFormValues): boolean => {
  if (!values.amount) return false
  const n = parseFloat(values.amount)
  // A credit-card bill template carries a negative amount; everything else
  // must be positive.
  return values.type === 'creditBill' ? n < 0 : n > 0
}

interface Props {
  values: TemplateFormValues
  onChange: (patch: Partial<TemplateFormValues>) => void
  accounts: Account[]
}

export const TemplateFields = ({ values, onChange, accounts }: Props) => {
  return (
    <>
      <div className="field">
        <label>Action type</label>
        <div className="segmented">
          <button
            type="button"
            className={`segmented-btn ${values.type === 'salary' ? 'active' : ''}`}
            onClick={() => onChange({ type: 'salary' })}
          >
            Income (salary)
          </button>
          <button
            type="button"
            className={`segmented-btn ${values.type === 'transfer' ? 'active' : ''}`}
            onClick={() => onChange({ type: 'transfer' })}
          >
            Transfer
          </button>
          <button
            type="button"
            className={`segmented-btn ${values.type === 'creditBill' ? 'active' : ''}`}
            onClick={() => onChange({ type: 'creditBill' })}
          >
            Credit card bill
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

      {values.type === 'creditBill' ? (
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
              {accounts.map((a) => (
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
              {accounts.map((a) => (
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