// RSU / foreign-investment fields for the add-investment form: the holding's
// own currency and a manually entered value. Readiness and payload building
// live with this kind too.
import { CURRENCY, SUPPORTED_CURRENCIES } from '../../../config'
import type { InvestmentFormValues } from '../types'
import type { AddForeignHoldingPayload } from './types'

interface Props {
  kind: 'rsu' | 'foreign_investment'
  values: InvestmentFormValues
  update: (patch: Partial<InvestmentFormValues>) => void
}

// An RSU or foreign investment is valued by a manually entered amount in
// the holding's own currency.
// One short reason per missing or wrong field — the single source of truth
// for the save gate; canSaveForeignHolding is derived from it.
export const missingForeignHolding = (
  values: InvestmentFormValues,
): string[] => {
  const missing: string[] = []
  if (values.name.trim().length === 0) {
    missing.push('The holding name is required.')
  }
  const amount = parseFloat(values.value)
  if (!Number.isFinite(amount)) {
    missing.push('Enter the current value as a number.')
  } else if (amount <= 0) {
    missing.push('The current value must be greater than zero.')
  }
  return missing
}

// The form is ready to save when nothing is missing.
export const canSaveForeignHolding = (
  values: InvestmentFormValues,
): boolean => missingForeignHolding(values).length === 0

export const foreignHoldingPayload = (
  kind: 'rsu' | 'foreign_investment',
  values: InvestmentFormValues,
): AddForeignHoldingPayload => ({
  type: kind,
  name: values.name.trim(),
  currency: values.currency,
  currentValue: parseFloat(values.value),
})

export const ForeignHoldingFields = ({ kind: _kind, values, update }: Props) => (
  <>
    <div className="field">
      <label htmlFor="inv-currency">Currency *</label>
      <select
        id="inv-currency"
        value={values.currency}
        onChange={(e) => update({ currency: e.target.value })}
      >
        {SUPPORTED_CURRENCIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </div>

    <div className="field">
      <label htmlFor="inv-value">Current value *</label>
      <input
        id="inv-value"
        type="number"
        min="0"
        step="0.01"
        value={values.value}
        onChange={(e) => update({ value: e.target.value })}
        placeholder="e.g. 12500"
      />
    </div>

    <p className="muted small">
      The value is entered by you in the holding's own currency and is stored
      as-is — amounts are not converted to {CURRENCY} yet. Update it from the
      investments list as it changes.
    </p>
  </>
)